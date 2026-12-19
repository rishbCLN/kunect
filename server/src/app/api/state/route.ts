import { requireUserId } from "@/lib/auth";
import { route } from "@/lib/errors";
import { getState } from "@/lib/kunect";

export const dynamic = "force-dynamic";

export const GET = route(async () => getState(await requireUserId()));
