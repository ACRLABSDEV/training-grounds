import { synthesizeBank } from "./synthesize";

const bank = synthesizeBank();
const buffers = Object.values(bank).flat(2).map((channel) => channel.buffer);
self.postMessage(bank, { transfer: buffers });
