import { json } from "../../server/http.js";

export const onRequest = () => json({ error: "notFound" }, 404);
