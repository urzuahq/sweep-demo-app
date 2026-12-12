import { loadConfig } from "../src/config.js";
import { createServices } from "../src/container.js";
import { openDatabase } from "../src/db/connection.js";
import { migrate } from "../src/db/migrate.js";
import { EquipmentRepository } from "../src/repositories/equipment.js";

const config = loadConfig();
const db = openDatabase(config.databasePath);
migrate(db);
const services = createServices(db, config);

const password = process.env.SEED_PASSWORD || "local-dev-password";

async function main(): Promise<void> {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (existing.n > 0) {
    console.log("Database already has users; skipping seed.");
    return;
  }

  await services.auth.register({ name: "Avery Admin", email: "admin@example.test", password }, "admin");
  await services.auth.register({ name: "Morgan Member", email: "member@example.test", password }, "member");

  const equipment = new EquipmentRepository(db);
  const items = [
    { name: "Projector A", category: "AV", location: "Room 2.04", description: "1080p projector with HDMI and USB-C inputs." },
    { name: "Conference speakerphone", category: "AV", location: "Room 2.04", description: "" },
    { name: "Mirrorless camera kit", category: "Photo", location: "Studio", description: "Body, two lenses and a tripod." },
    { name: "Soldering station", category: "Lab", location: "Workshop", description: "Temperature controlled, with fume extractor." },
    { name: "3D printer", category: "Lab", location: "Workshop", description: "Handles PLA and PETG." },
    { name: "Loan laptop", category: "Computing", location: "Front desk", description: "Standard developer image." },
  ];
  for (const item of items) equipment.create(item);

  console.log(`Seeded 2 users (password from SEED_PASSWORD or the local default) and ${items.length} equipment items.`);
}

main().finally(() => db.close());
