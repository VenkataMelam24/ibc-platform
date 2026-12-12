import { Camera, Pencil } from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";

import ConnectAlexaCard from "../../components/alexa/ConnectAlexaCard";
import ConnectClaudeCard from "../../components/claude/ConnectClaudeCard";
import AvatarInitials from "../../components/ui/AvatarInitials";
import { useAuth } from "../../services/AuthContext";
import {
  getMyProfile,
  updateMyProfile,
  uploadMyProfileImage,
} from "../../services/myProfileService";
import type { MyProfile } from "../../types/myProfile";
import { getRoleDisplayName } from "../../utils/roleDisplay";
import StaffProfilePage from "../staff/ProfilePage";


const PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const PROFILE_IMAGE_ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);


export default function MyProfilePage() {
  const { refreshUser, user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    address: "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [imageUploadError, setImageUploadError] = useState("");
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [cropImageUrl, setCropImageUrl] = useState<string | null>(null);
  const [cropPosition, setCropPosition] = useState({ x: 0, y: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function loadProfile() {
      setIsLoading(true);
      setError("");
      try {
        const response = await getMyProfile();
        if (!isMounted) return;
        applyProfile(response);
      } catch (caughtError) {
        if (!isMounted) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load profile.",
        );
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }
    void loadProfile();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (imagePreviewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    },
    [imagePreviewUrl],
  );

  useEffect(
    () => () => {
      if (cropImageUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(cropImageUrl);
      }
    },
    [cropImageUrl],
  );

  if (user?.role === "STAFF") {
    return <StaffProfilePage />;
  }

  function applyProfile(nextProfile: MyProfile) {
    setProfile(nextProfile);
    setForm({
      full_name: nextProfile.full_name ?? "",
      phone: nextProfile.phone ?? "",
      address: nextProfile.address ?? "",
    });
  }

  function closeCropModal() {
    setCropImageUrl((currentUrl) => {
      if (currentUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(currentUrl);
      }
      return null;
    });
    setCropPosition({ x: 0, y: 0 });
    setCropZoom(1);
    setCroppedAreaPixels(null);
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setError("");
    setSuccess("");
    setIsSaving(true);
    try {
      const updated = await updateMyProfile({
        full_name: form.full_name,
        phone: form.phone || null,
        address: form.address || null,
      });
      applyProfile(updated);
      await refreshUser().catch(() => null);
      setIsEditing(false);
      setSuccess("Profile updated.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "Unable to update profile.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const selectedFile = input.files?.[0];
    if (!selectedFile) {
      return;
    }
    setError("");
    setSuccess("");
    setImageUploadError("");
    if (!PROFILE_IMAGE_ALLOWED_TYPES.has(selectedFile.type)) {
      setImageUploadError("Unsupported file type. Please choose JPG, PNG, or WEBP.");
      input.value = "";
      return;
    }
    if (selectedFile.size > PROFILE_IMAGE_MAX_BYTES) {
      setImageUploadError("File too large. Maximum allowed size is 2MB.");
      input.value = "";
      return;
    }
    const selectedImageUrl = URL.createObjectURL(selectedFile);
    setCropImageUrl((currentUrl) => {
      if (currentUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(currentUrl);
      }
      return selectedImageUrl;
    });
    setCropPosition({ x: 0, y: 0 });
    setCropZoom(1);
    setCroppedAreaPixels(null);
    input.value = "";
  }

  async function handleSaveCroppedPhoto() {
    if (!cropImageUrl || !croppedAreaPixels) {
      setImageUploadError("Crop failed. Please adjust the photo and try again.");
      return;
    }
    setError("");
    setSuccess("");
    setImageUploadError("");
    setIsUploadingImage(true);
    try {
      const croppedFile = await createCroppedProfileFile(cropImageUrl, croppedAreaPixels);
      const updatedUser = await uploadMyProfileImage(croppedFile);
      const localPreviewUrl = URL.createObjectURL(croppedFile);
      setImagePreviewUrl((currentPreviewUrl) => {
        if (currentPreviewUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(currentPreviewUrl);
        }
        return localPreviewUrl;
      });
      setProfile((currentProfile) =>
        currentProfile
          ? {
              ...currentProfile,
              profile_image_url: updatedUser.profile_image_url ?? null,
            }
          : currentProfile,
      );
      await refreshUser().catch(() => null);
      closeCropModal();
      setSuccess("Profile photo updated.");
    } catch (caughtError) {
      setImageUploadError(
        caughtError instanceof Error ? caughtError.message : "Upload failed",
      );
    } finally {
      setIsUploadingImage(false);
    }
  }

  if (isLoading) {
    return <div className="h-96 animate-pulse rounded-3xl bg-white" />;
  }

  const roleLabel = getRoleDisplayName(profile?.role);
  const branchLabel =
    profile?.branch_name && profile.branch_code
      ? `${profile.branch_name} (${profile.branch_code})`
      : profile?.branch_name ?? "All branches";
  const assignedBranches = profile?.assigned_branches ?? [];
  const trainedAreas = profile?.trained_areas ?? [];

  return (
    <div className="space-y-5">
      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-2xl border border-[#27AE60]/25 bg-[#27AE60]/10 px-4 py-3 text-sm font-bold text-[#166534]">
          {success}
        </div>
      ) : null}

      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="relative">
            <AvatarInitials
              className="ring-2 ring-[#C0392B]/20"
              imageUrl={imagePreviewUrl ?? profile?.profile_image_url}
              name={profile?.full_name}
              size="lg"
            />
            <button
              aria-label={
                profile?.profile_image_url ? "Change profile photo" : "Upload profile photo"
              }
              className="absolute -bottom-1 -right-1 inline-flex h-7 w-7 items-center justify-center rounded-full border border-white bg-[#C0392B] text-white shadow-sm transition hover:bg-[#A93226] focus:outline-none focus:ring-2 focus:ring-[#C0392B]/35 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isUploadingImage}
              type="button"
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={14} />
            </button>
            <input
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              type="file"
              onChange={handleImageSelect}
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black text-gray-900">
              {profile?.full_name}
            </h1>
            <p className="text-sm text-gray-600">{profile?.email}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <button
                className="text-sm font-bold text-[#C0392B] hover:text-[#A93226] disabled:cursor-not-allowed disabled:text-gray-400"
                disabled={isUploadingImage}
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploadingImage
                  ? "Uploading..."
                  : profile?.profile_image_url
                    ? "Change Photo"
                    : "Upload Photo"}
              </button>
              <span className="text-xs font-semibold text-gray-500">
                JPG, PNG or WEBP · max 2MB
              </span>
            </div>
            {imageUploadError ? (
              <p className="mt-1 text-xs font-semibold text-red-600">{imageUploadError}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#C0392B]/10 px-3 py-1 text-xs font-black text-[#C0392B]">
                {roleLabel}
              </span>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-black text-gray-600">
                {branchLabel}
              </span>
            </div>
          </div>
        </div>
      </section>

      <ConnectAlexaCard />

      <ConnectClaudeCard />

      <form
        className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm"
        onSubmit={handleProfileSubmit}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black text-gray-900">Personal Information</h2>
          {!isEditing ? (
            <button
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-black text-gray-700"
              type="button"
              onClick={() => setIsEditing(true)}
            >
              <Pencil size={15} />
              Edit
            </button>
          ) : null}
        </div>
        <div className="mt-4 space-y-3">
          <ProfileField
            editable={isEditing}
            label="Full name"
            value={form.full_name}
            onChange={(value) =>
              setForm((current) => ({ ...current, full_name: value }))
            }
          />
          <ReadOnlyField
            label="Email"
            note="Contact Head Office to change email."
            value={profile?.email}
          />
          <ProfileField
            editable={isEditing}
            label="Phone"
            value={form.phone}
            onChange={(value) =>
              setForm((current) => ({ ...current, phone: value }))
            }
          />
          <ProfileField
            editable={isEditing}
            label="Address"
            multiline
            value={form.address}
            onChange={(value) =>
              setForm((current) => ({ ...current, address: value }))
            }
          />
        </div>
        {isEditing ? (
          <div className="mt-5 flex justify-end gap-3">
            <button
              className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700"
              disabled={isSaving}
              type="button"
              onClick={() => {
                if (profile) applyProfile(profile);
                setIsEditing(false);
              }}
            >
              Cancel
            </button>
            <button
              className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-[color:#FFFFFF] disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Saving..." : "Save"}
            </button>
          </div>
        ) : null}
      </form>

      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-gray-900">Employment Details</h2>
        <div className="mt-4 space-y-3">
          <ReadOnlyField label="Role" value={roleLabel || "Not assigned"} />
          <ReadOnlyField label="Primary branch" value={branchLabel} />
          <ReadOnlyField
            label="Assigned branches"
            value={
              assignedBranches.length
                ? assignedBranches
                    .map((branch) =>
                      branch.is_primary
                        ? `${branch.branch_name} (${branch.branch_code}) • Primary`
                        : `${branch.branch_name} (${branch.branch_code})`,
                    )
                    .join(", ")
                : "Not assigned"
            }
          />
          <ReadOnlyField
            label="Trained area"
            value={profile?.trained_area || (trainedAreas.length ? trainedAreas.join(", ") : "Not connected yet")}
          />
          <ReadOnlyField label="Status" value={toTitleCase(profile?.status ?? "ACTIVE")} />
        </div>
      </section>

      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-gray-900">Account Details</h2>
        <div className="mt-4 space-y-3">
          <ReadOnlyField label="Email" value={profile?.email} />
          <ReadOnlyField
            label="Account status"
            value={profile?.is_active ? "Active" : "Inactive"}
          />
          <ReadOnlyField
            label="Last login"
            value={formatBerlinDateTime(profile?.last_login_at)}
          />
          <ReadOnlyField
            label="Joined"
            value={formatBerlinDateTime(profile?.joined_at)}
          />
        </div>
      </section>

      {cropImageUrl ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 px-4">
          <section className="w-full max-w-[420px] rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-black text-gray-900">Adjust Profile Photo</h2>
            <p className="mt-1 text-sm text-gray-600">
              Move and zoom the photo to fit inside the circle.
            </p>
            <div className="relative mt-4 h-[300px] w-full overflow-hidden rounded-xl bg-gray-100">
              <Cropper
                aspect={1}
                crop={cropPosition}
                cropShape="round"
                image={cropImageUrl}
                showGrid={false}
                zoom={cropZoom}
                onCropChange={setCropPosition}
                onCropComplete={(_, pixels) => setCroppedAreaPixels(pixels)}
                onZoomChange={setCropZoom}
              />
            </div>
            <div className="mt-4">
              <label className="mb-2 block text-xs font-bold uppercase tracking-[0.1em] text-gray-500">
                Zoom
              </label>
              <input
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-gray-200 accent-[#C0392B]"
                disabled={isUploadingImage}
                max={3}
                min={1}
                step={0.01}
                type="range"
                value={cropZoom}
                onChange={(event) => setCropZoom(Number(event.target.value))}
              />
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isUploadingImage}
                type="button"
                onClick={closeCropModal}
              >
                Cancel
              </button>
              <button
                className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-[color:#FFFFFF] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isUploadingImage}
                type="button"
                onClick={() => {
                  void handleSaveCroppedPhoto();
                }}
              >
                {isUploadingImage ? "Uploading..." : "Save Photo"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}


function ProfileField({
  editable,
  label,
  multiline = false,
  onChange,
  value,
}: {
  editable: boolean;
  label: string;
  multiline?: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  if (!editable) {
    return <ReadOnlyField label={label} value={value || "Not added"} />;
  }

  return (
    <label className="block">
      <span className="mb-2 block text-sm font-black text-gray-700">{label}</span>
      {multiline ? (
        <textarea
          className="min-h-24 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-900 outline-none focus:border-[#E8B96A]"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          className="h-12 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-[#E8B96A]"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}


function ReadOnlyField({
  label,
  note,
  value,
}: {
  label: string;
  note?: string;
  value?: string | null;
}) {
  return (
    <div className="rounded-2xl bg-gray-50 px-4 py-3">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-gray-500">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-bold text-gray-900">
        {value || "Not available"}
      </p>
      {note ? <p className="mt-1 text-xs text-gray-500">{note}</p> : null}
    </div>
  );
}


function formatBerlinDateTime(value?: string | null) {
  if (!value) {
    return "Not available";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "Not available";
  }
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  }).format(parsed);
}


function toTitleCase(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}


async function createCroppedProfileFile(
  imageUrl: string,
  cropAreaPixels: Area,
): Promise<File> {
  const image = await loadImageFromUrl(imageUrl);
  const outputSize = 512;
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Crop failed. Please try again.");
  }

  context.clearRect(0, 0, outputSize, outputSize);
  context.save();
  context.beginPath();
  context.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
  context.clip();
  context.drawImage(
    image,
    cropAreaPixels.x,
    cropAreaPixels.y,
    cropAreaPixels.width,
    cropAreaPixels.height,
    0,
    0,
    outputSize,
    outputSize,
  );
  context.restore();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) {
    throw new Error("Crop failed. Please try again.");
  }
  return new File([blob], "profile-image.png", { type: "image/png" });
}


function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to read selected image."));
    image.src = url;
  });
}
