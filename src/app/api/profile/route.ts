import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { saveProfileSchema } from "@/lib/cloud-profile";
import { readProfile, saveProfile } from "@/lib/profile-storage";
import { readJson } from "@/lib/request-json";

export async function GET() {
  try { const { user } = await requireIdentity(); return privateJson(await readProfile(user.id)); }
  catch (error) { return apiErrorResponse(error); }
}
export async function PUT(request: Request) {
  try {
    requireSameOrigin(request);
    const { user } = await requireIdentity();
    const parsed = saveProfileSchema.safeParse(await readJson(request, 2_000_000));
    if (!parsed.success) throw new ApiError(400, "INVALID_PROFILE", "画像或手记格式不正确，请检查内容后重试。");
    if (parsed.data.expectedOwnerId !== user.id) throw new ApiError(409, "IDENTITY_CHANGED", "登录身份已变化。请备份草稿后读取当前身份的资料。");
    return privateJson(await saveProfile(user.id, parsed.data));
  } catch (error) { return apiErrorResponse(error); }
}
