import { z } from "zod";
import { ApiError, apiErrorResponse, privateJson } from "@/lib/auth";
import { isShared, publicPerson } from "@/lib/cloud-profile";
import { readProfile } from "@/lib/profile-storage";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "没有找到这张名片。");
    const profile = await readProfile(id);
    if (!profile.revision || !isShared(profile.data)) throw new ApiError(404, "NOT_SHARED", "这张名片尚未公开，或已被本人撤回。");
    return privateJson({ person: publicPerson(id, profile.data), revision: profile.revision });
  } catch (error) { return apiErrorResponse(error); }
}
