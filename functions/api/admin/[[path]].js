import { handleAdmin } from "../../../server/admin.js";

export const onRequest = ({ request, env, params }) => handleAdmin(request, env, [].concat(params.path || []).join("/"));
