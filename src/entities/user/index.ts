// User entity surface: public user type, avatar component and display name helper.
import type { PublicUser } from "./model/types";
import { UserAvatar } from "./ui/UserAvatar";
import type { UserAvatarProps } from "./ui/UserAvatar";
import { userDisplayName } from "./lib/userDisplayName";

export { UserAvatar, userDisplayName };
export type { PublicUser, UserAvatarProps };
