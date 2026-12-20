import { clientIp, createSession } from "@/lib/auth";
import { readJson, route } from "@/lib/errors";
import { signUp } from "@/lib/kunect";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const user = await signUp({ name: body.name, email: body.email, password: body.password }, await clientIp());
  // The app keeps this token in the phone's secure storage and sends it with every request.
  return { ok: true, token: await createSession(user.id) };
});
