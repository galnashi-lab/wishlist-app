import { ensureTelegram, pairingLink } from "../src/lib/telegram";
ensureTelegram()
  .then((username) => {
    const { link } = pairingLink(username);
    if (!link.startsWith("https://t.me/" + username + "?start="))
      throw Error("Invalid link");
    console.log("Telegram webhook verified for @" + username);
  })
  .catch((error) => {
    console.error("Telegram setup failed:", error.message);
    if (!process.argv.includes("--optional")) process.exitCode = 1;
  });
