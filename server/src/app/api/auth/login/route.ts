import { clientIp, createSession } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { logIn } from "@/lib/kunect";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const user = await logIn({ email: body.email, password: body.password }, await clientIp());
  // The app keeps this token in the phone's secure storage and sends it with every request.
  return { ok: true, token: await createSession(user.id) };
});
