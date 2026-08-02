import "dotenv/config";
import { createApp } from "./app.js";

const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4173);
const dev = process.env.NODE_ENV !== "production";
const app = await createApp({ dev });

app.listen(port, host, () => {
  console.log(`ModelProbe running at http://${host}:${port}`);
});
