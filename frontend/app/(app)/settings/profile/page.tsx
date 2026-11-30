import { Suspense } from "react";
import { EditProfileView } from "@/features/profile/EditProfileView";

export default function EditProfilePage() {
  return (
    <Suspense fallback={null}>
      <EditProfileView />
    </Suspense>
  );
}