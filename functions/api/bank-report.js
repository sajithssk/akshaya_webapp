import { handleReport } from "../../server/bankreport.js";

export const onRequestPost = ({ request, env }) => handleReport(request, env);
