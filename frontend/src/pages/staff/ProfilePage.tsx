import { Camera, ChevronDown, ChevronRight, Clock, LogOut, Pencil, TrendingUp } from "lucide-react";
import { ChangeEvent, FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { useNavigate } from "react-router-dom";

import ConnectAlexaCard from "../../components/alexa/ConnectAlexaCard";
import AvatarInitials from "../../components/ui/AvatarInitials";
import { useAuth } from "../../services/AuthContext";
import { getMyPerformanceSummary } from "../../services/staffAttendanceService";
import {
  getStaffProfile,
  uploadMyProfileImage,
  updateStaffBankDetails,
  updateStaffProfile,
} from "../../services/staffMeService";
import type { StaffPerformanceSummary } from "../../types/staffAttendance";
import type { StaffProfile } from "../../types/staffMe";


const PROFILE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const PROFILE_IMAGE_ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);


export default function ProfilePage() {
  const navigate = useNavigate();
  const { logout, refreshUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [personalForm, setPersonalForm] = useState({
    full_name: "",
    phone: "",
    address: "",
  });
  const [bankForm, setBankForm] = useState({
    account_holder_name: "",
    bank_name: "",
    account_number: "",
    sort_code: "",
    iban: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);
  const [isSavingBank, setIsSavingBank] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState("");
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [cropImageUrl, setCropImageUrl] = useState<string | null>(null);
  const [cropPosition, setCropPosition] = useState({ x: 0, y: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [isEditingPersonal, setIsEditingPersonal] = useState(false);
  const [isEditingBank, setIsEditingBank] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [performance, setPerformance] = useState<StaffPerformanceSummary | null>(null);
  const [openSection, setOpenSection] = useState<"personal" | "employment" | "bank" | "performance" | null>(null);

  function toggleSection(section: "personal" | "employment" | "bank" | "performance") {
    setOpenSection((current) => (current === section ? null : section));
  }

  useEffect(() => {
    let isMounted = true;
    async function loadProfile() {
      setIsLoading(true);
      setError("");
      try {
        const [response, perfResponse] = await Promise.all([
          getStaffProfile(),
          getMyPerformanceSummary().catch(() => null),
        ]);
        if (!isMounted) return;
        applyProfile(response);
        setPerformance(perfResponse);
      } catch (caughtError) {
        if (!isMounted) return;
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load staff profile.",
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

  function applyProfile(nextProfile: StaffProfile) {
    setProfile(nextProfile);
    setPersonalForm({
      full_name: nextProfile.full_name ?? "",
      phone: nextProfile.phone ?? "",
      address: nextProfile.address ?? "",
    });
    setBankForm({
      account_holder_name: nextProfile.account_holder_name ?? "",
      bank_name: nextProfile.bank_name ?? "",
      account_number: nextProfile.account_number ?? "",
      sort_code: nextProfile.sort_code ?? "",
      iban: nextProfile.iban ?? "",
    });
  }

  async function handlePersonalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSavingPersonal(true);
    try {
      const response = await updateStaffProfile(personalForm);
      applyProfile(response);
      setIsEditingPersonal(false);
      setSuccess("Personal information updated.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update personal information.",
      );
    } finally {
      setIsSavingPersonal(false);
    }
  }

  async function handleBankSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSavingBank(true);
    try {
      const response = await updateStaffBankDetails(bankForm);
      applyProfile(response);
      setIsEditingBank(false);
      setSuccess("Bank details updated.");
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to update bank details.",
      );
    } finally {
      setIsSavingBank(false);
    }
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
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

  async function handleProfileImageSelect(event: ChangeEvent<HTMLInputElement>) {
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
              onChange={handleProfileImageSelect}
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black text-gray-900">
              {profile?.full_name}
            </h1>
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
                Staff
              </span>
              {profile?.branch_name ? (
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-black text-gray-600">
                  {profile.branch_name}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* ── Personal Information ── */}
      <form
        className="rounded-2xl border border-gray-200 bg-white shadow-sm"
        onSubmit={handlePersonalSubmit}
      >
        <AccordionHeader
          icon={<Pencil size={15} />}
          open={openSection === "personal"}
          title="Personal Information"
          onToggle={() => { toggleSection("personal"); setIsEditingPersonal(false); }}
        />
        {openSection === "personal" ? (
          <div className="border-t border-gray-100 px-5 pb-5 pt-4">
            <div className="space-y-3">
              <ProfileField
                editable={isEditingPersonal}
                label="Full name"
                value={personalForm.full_name}
                onChange={(value) =>
                  setPersonalForm((current) => ({ ...current, full_name: value }))
                }
              />
              <ReadOnlyField
                label="Email"
                note="Contact Head Office to change email."
                value={profile?.email}
              />
              <ProfileField
                editable={isEditingPersonal}
                label="Phone"
                value={personalForm.phone}
                onChange={(value) =>
                  setPersonalForm((current) => ({ ...current, phone: value }))
                }
              />
              <ProfileField
                editable={isEditingPersonal}
                label="Address"
                multiline
                value={personalForm.address}
                onChange={(value) =>
                  setPersonalForm((current) => ({ ...current, address: value }))
                }
              />
            </div>
            {!isEditingPersonal ? (
              <button
                className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-black text-gray-700"
                type="button"
                onClick={() => setIsEditingPersonal(true)}
              >
                <Pencil size={14} /> Edit
              </button>
            ) : (
              <FormActions
                isSaving={isSavingPersonal}
                onCancel={() => {
                  if (profile) applyProfile(profile);
                  setIsEditingPersonal(false);
                }}
              />
            )}
          </div>
        ) : null}
      </form>

      {/* ── Employment Details ── */}
      <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <AccordionHeader
          icon={<ChevronRight size={15} />}
          open={openSection === "employment"}
          title="Employment Details"
          onToggle={() => toggleSection("employment")}
        />
        {openSection === "employment" ? (
          <div className="border-t border-gray-100 px-5 pb-5 pt-4">
            <div className="space-y-3">
              <ReadOnlyField
                label="Trained area"
                value={profile?.trained_area ?? "Not connected yet"}
              />
              <ReadOnlyField
                label="Employment type"
                value={profile?.employment_type ?? "Not connected yet"}
              />
              <ReadOnlyField label="Branch" value={profile?.branch_name ?? "Not assigned"} />
            </div>
            <p className="mt-4 text-sm text-gray-500">
              Contact your Branch Manager to update employment details.
            </p>
          </div>
        ) : null}
      </section>

      {/* ── Bank Details ── */}
      <form
        className="rounded-2xl border border-gray-200 bg-white shadow-sm"
        onSubmit={handleBankSubmit}
      >
        <AccordionHeader
          icon={<Pencil size={15} />}
          open={openSection === "bank"}
          title="Bank Details"
          onToggle={() => { toggleSection("bank"); setIsEditingBank(false); }}
        />
        {openSection === "bank" ? (
          <div className="border-t border-gray-100 px-5 pb-5 pt-4">
            <p className="mb-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500">
              Your bank details are confidential and used only by Head Office for payroll.
            </p>
            <div className="space-y-3">
              <ProfileField
                editable={isEditingBank}
                label="Account holder name"
                value={bankForm.account_holder_name}
                onChange={(value) =>
                  setBankForm((current) => ({ ...current, account_holder_name: value }))
                }
              />
              <ProfileField
                editable={isEditingBank}
                label="Bank name"
                value={bankForm.bank_name}
                onChange={(value) =>
                  setBankForm((current) => ({ ...current, bank_name: value }))
                }
              />
              <ProfileField
                displayValue={maskTail(bankForm.account_number)}
                editable={isEditingBank}
                label="Account number"
                value={bankForm.account_number}
                onChange={(value) =>
                  setBankForm((current) => ({ ...current, account_number: value }))
                }
              />
              <ProfileField
                editable={isEditingBank}
                label="Sort code"
                value={bankForm.sort_code}
                onChange={(value) =>
                  setBankForm((current) => ({ ...current, sort_code: value }))
                }
              />
              <ProfileField
                displayValue={maskIban(bankForm.iban)}
                editable={isEditingBank}
                label="IBAN"
                value={bankForm.iban}
                onChange={(value) =>
                  setBankForm((current) => ({ ...current, iban: value }))
                }
              />
            </div>
            {!isEditingBank ? (
              <button
                className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-black text-gray-700"
                type="button"
                onClick={() => setIsEditingBank(true)}
              >
                <Pencil size={14} /> Edit
              </button>
            ) : (
              <FormActions
                isSaving={isSavingBank}
                onCancel={() => {
                  if (profile) applyProfile(profile);
                  setIsEditingBank(false);
                }}
              />
            )}
          </div>
        ) : null}
      </form>

      {/* ── Performance ── */}
      {performance ? (
        <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
          <AccordionHeader
            icon={<TrendingUp size={15} />}
            open={openSection === "performance"}
            title="Performance"
            onToggle={() => toggleSection("performance")}
          />
          {openSection === "performance" ? (
            <div className="border-t border-gray-100 px-5 pb-5 pt-4">
              <PerformanceContent performance={performance} />
            </div>
          ) : null}
        </section>
      ) : null}

      <ConnectAlexaCard />

      <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-gray-900">Account</h2>
        <button
          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-red-200 text-sm font-black text-red-700"
          type="button"
          onClick={() => setConfirmLogoutOpen(true)}
        >
          <LogOut size={18} />
          Sign Out
        </button>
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

      {confirmLogoutOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
          <section className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-black text-gray-900">Sign out?</h2>
            <p className="mt-2 text-sm text-gray-500">
              You will need to sign in again to access your IBC workspace.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700"
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
              >
                Cancel
              </button>
              <button
                className="min-h-11 rounded-xl bg-[#C0392B] px-4 text-sm font-black text-[color:#FFFFFF]"
                type="button"
                onClick={handleLogout}
              >
                Sign Out
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}


function SectionHeader({
  editing,
  onEdit,
  title,
}: {
  editing: boolean;
  onEdit: () => void;
  title: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-black text-gray-900">{title}</h2>
      {!editing ? (
        <button
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-black text-gray-700"
          type="button"
          onClick={onEdit}
        >
          <Pencil size={15} />
          Edit
        </button>
      ) : null}
    </div>
  );
}


function ProfileField({
  displayValue,
  editable,
  label,
  multiline = false,
  onChange,
  value,
}: {
  displayValue?: string;
  editable: boolean;
  label: string;
  multiline?: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  if (!editable) {
    return (
      <ReadOnlyField
        label={label}
        value={(displayValue ?? value) || "Not added"}
      />
    );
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
        {value || "Not added"}
      </p>
      {note ? <p className="mt-1 text-xs text-gray-500">{note}</p> : null}
    </div>
  );
}


function FormActions({
  isSaving,
  onCancel,
}: {
  isSaving: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="mt-5 flex justify-end gap-3">
      <button
        className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-black text-gray-700"
        disabled={isSaving}
        type="button"
        onClick={onCancel}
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
  );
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


function maskTail(value?: string | null) {
  if (!value) return "Not added";
  const tail = value.slice(-4);
  return `Ending ${tail}`;
}


function maskIban(value?: string | null) {
  if (!value) return "Not added";
  if (value.length <= 8) return "Saved";
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}


function AccordionHeader({
  icon,
  open,
  title,
  onToggle,
}: {
  icon: ReactNode;
  open: boolean;
  title: string;
  onToggle: () => void;
}) {
  return (
    <button
      className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      type="button"
      onClick={onToggle}
    >
      <span className="text-[15px] font-black text-gray-900">{title}</span>
      <span className={[
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors",
        open ? "bg-[#6B1E2E]/10 text-[#6B1E2E]" : "bg-gray-100 text-gray-400",
      ].join(" ")}>
        {open ? <ChevronDown size={14} /> : icon}
      </span>
    </button>
  );
}


function PerformanceContent({ performance }: { performance: StaffPerformanceSummary }) {
  const pct = performance.attendance_percentage;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const strokeDash = (pct / 100) * circumference;
  const color = pct >= 90 ? "#27AE60" : pct >= 70 ? "#F39C12" : "#C0392B";
  const fyStart = new Date(performance.period_start);
  const fyLabel = `FY ${fyStart.getFullYear()}/${String(fyStart.getFullYear() + 1).slice(2)}`;

  return (
    <div>
      <span className="inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-black text-gray-500 mb-4">
        {fyLabel}
      </span>

      {/* Attendance % arc */}
      <div className="flex items-center gap-5">
        <div className="relative shrink-0">
          <svg height={88} viewBox="0 0 88 88" width={88}>
            <circle cx="44" cy="44" r={radius} fill="none" stroke="#F3F4F6" strokeWidth="8" />
            <circle
              cx="44" cy="44" r={radius}
              fill="none" stroke={color} strokeWidth="8"
              strokeDasharray={`${strokeDash} ${circumference}`}
              strokeLinecap="round"
              transform="rotate(-90 44 44)"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-black" style={{ color }}>{pct.toFixed(0)}%</span>
            <span className="text-[10px] font-semibold text-gray-400">Attendance</span>
          </div>
        </div>
        <div className="flex-1 space-y-2.5">
          <StatRow
            label="Shifts attended"
            value={`${performance.shifts_attended} / ${performance.shifts_scheduled}`}
          />
          <div className="h-px bg-gray-100" />
          <StatRow
            label="Scheduled hours"
            value={`${performance.scheduled_hours}h`}
          />
          <div className="h-px bg-gray-100" />
          <StatRow
            label="Completed hours"
            value={`${performance.completed_hours}h`}
          />
        </div>
      </div>

      {/* Late arrivals */}
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-gray-50 px-4 py-3">
        <span className={[
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
          performance.late_arrivals === 0
            ? "bg-[#27AE60]/10 text-[#27AE60]"
            : performance.late_arrivals <= 3
              ? "bg-[#F39C12]/10 text-[#B9770E]"
              : "bg-[#C0392B]/10 text-[#C0392B]",
        ].join(" ")}>
          <Clock size={16} />
        </span>
        <div>
          <p className="text-sm font-black text-gray-900">
            {performance.late_arrivals === 0
              ? "No late arrivals"
              : `${performance.late_arrivals} late arrival${performance.late_arrivals === 1 ? "" : "s"}`}
          </p>
          <p className="text-[11px] text-gray-400">More than 10 min after shift start</p>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] text-gray-400">
        Period: {new Date(performance.period_start).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} –{" "}
        {new Date(performance.period_end).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
      </p>
    </div>
  );
}


function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-gray-500">{label}</span>
      <span className="text-sm font-black text-gray-900">{value}</span>
    </div>
  );
}
