import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { createInterface } from "readline";

const apiId = 30451265;
const apiHash = "a6f3a7b45a7cafe32674cb5b4c5abac2";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, res));

const stringSession = new StringSession("");
const client = new TelegramClient(stringSession, apiId, apiHash, {
  connectionRetries: 5,
});

await client.start({
  phoneNumber: async () => await ask("Enter your phone number (with country code, e.g. +1...): "),
  password: async () => await ask("Enter your 2FA password (if set): "),
  phoneCode: async () => await ask("Enter the code Telegram sent you: "),
  onError: (err) => console.log("Error:", err),
});

console.log("\n=== SUCCESS ===");
console.log("Save this session string (add to wrangler.toml as TELEGRAM_SESSION):\n");
console.log(client.session.save());
console.log("\n===============\n");

await client.disconnect();
rl.close();
process.exit(0);
