"use client";

import { Header } from "@/components/layout/header";
import { cn } from "@/lib/utils";
import Link from "next/link";
import {
  Settings as SettingsIcon,
  Bot,
  BotOff,
  Mic,
  Phone,
  Mail,
  MessageCircle,
  Save,
  Eye,
  EyeOff,
  CheckCircle,
  AlertCircle,
  Loader2,
  ShieldCheck,
  HeartHandshake,
  Globe,
} from "lucide-react";
import WebsitesManager from "@/components/dashboard/websites-manager";
import { withBusinessParam } from "@/lib/business-param";
import { useEffect, useState, useCallback } from "react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface SettingsData {
  businessName: string;
  businessDesc: string;
  welcomeMessage: string;
  tone: string;
  language: string;
  aiProvider: string;
  aiModel: string;
  aiApiKey: string;
  maxTokens: number;
  temperature: number;
  elevenLabsKey: string;
  elevenLabsVoice: string;
  twilioSid: string;
  twilioToken: string;
  twilioPhone: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFrom: string;
  imapHost: string;
  imapPort: number;
  imapUser: string;
  imapPass: string;
  whatsappMode: string;
  whatsappApiKey: string;
  whatsappPhone: string;
  /** Phase 5 (user decision 17): global AI kill-switch. */
  aiEnabled: boolean;
  /** Behaviour package (owner directive 2026-10-21): review asks,
   *  proactive follow-ups, review link + timing. */
  reviewRequestsEnabled: boolean;
  followUpsEnabled: boolean;
  reviewUrl: string;
  followUpOrderCheckInHours: number;
  followUpDroppedHours: number;
  /** Leg E: business-set takeover auto-revert timer, in minutes (0 = never). */
  takeoverAutoRevertMinutes: number;
  /** Leg I: delivered-order review request switch. OFF by default. */
  orderReviewRequestsEnabled: boolean;
}

type SectionKey =
  | "general"
  | "ai"
  | "voice"
  | "phone"
  | "email"
  | "whatsapp"
  | "websites";

interface TabDef {
  key: SectionKey;
  label: string;
  icon: React.ElementType;
}

// ---------------------------------------------------------------------------
// Tab definitions
// ---------------------------------------------------------------------------

const tabs: TabDef[] = [
  { key: "general", label: "General", icon: SettingsIcon },
  { key: "ai", label: "AI Configuration", icon: Bot },
  { key: "voice", label: "Voice (ElevenLabs)", icon: Mic },
  { key: "phone", label: "Phone (Twilio)", icon: Phone },
  { key: "email", label: "Email (SMTP/IMAP)", icon: Mail },
  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { key: "websites", label: "Websites", icon: Globe },
];

// Which fields belong to each section (used for partial saves)
// Done-for-you model: the AI provider, model and API key are managed by our
// team — the customer dashboard never reads or writes them. They stay in the
// data model (settings.aiProvider/aiModel/aiApiKey/aiKeys) for team tooling,
// but sectionFields below intentionally EXCLUDES them so no customer action
// can ever touch key material.
const sectionFields: Record<SectionKey, (keyof SettingsData)[]> = {
  general: ["businessName", "businessDesc", "welcomeMessage", "tone", "language"],
  ai: [
    "aiEnabled",
    "maxTokens",
    "temperature",
    "reviewRequestsEnabled",
    "followUpsEnabled",
    "reviewUrl",
    "followUpOrderCheckInHours",
    "followUpDroppedHours",
    "takeoverAutoRevertMinutes",
    "orderReviewRequestsEnabled",
  ],
  voice: ["elevenLabsKey", "elevenLabsVoice"],
  phone: ["twilioSid", "twilioToken", "twilioPhone"],
  email: [
    "smtpHost",
    "smtpPort",
    "smtpUser",
    "smtpPass",
    "smtpFrom",
    "imapHost",
    "imapPort",
    "imapUser",
    "imapPass",
  ],
  whatsapp: ["whatsappMode", "whatsappApiKey", "whatsappPhone"],
  // Websites manage themselves through their own API (add/re-check/
  // remove + website-creation applications) — no settings fields.
  websites: [],
};

// ---------------------------------------------------------------------------
// Toast component
// ---------------------------------------------------------------------------

interface Toast {
  id: number;
  type: "success" | "error";
  message: string;
}

function ToastContainer({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium transition-all animate-in slide-in-from-right",
            t.type === "success"
              ? "bg-rbai-success text-white"
              : "bg-rbai-danger text-white"
          )}
        >
          {t.type === "success" ? (
            <CheckCircle className="h-4 w-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
          )}
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reusable form components
// ---------------------------------------------------------------------------

function FormField({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-rbai-text">
        {label}
      </label>
      {description && (
        <p className="text-xs text-rbai-text-light">{description}</p>
      )}
      {children}
    </div>
  );
}

const inputClasses =
  "w-full px-3 py-2 text-sm border border-rbai-border rounded-lg bg-rbai-bg text-rbai-text placeholder:text-rbai-text-light/60 focus:outline-none focus:ring-2 focus:ring-rbai-primary/30 focus:border-rbai-primary transition-colors";

function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={inputClasses}
    />
  );
}

function NumberInput({
  value,
  onChange,
  min,
  max,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      min={min}
      max={max}
      className={inputClasses}
    />
  );
}

function TextareaInput({
  value,
  onChange,
  placeholder,
  rows = 3,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      className={cn(inputClasses, "resize-none")}
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClasses}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(inputClasses, "pr-10")}
      />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-rbai-text-light hover:text-rbai-text rounded transition-colors"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function SliderInput({
  value,
  onChange,
  min,
  max,
  step,
  displayValue,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  displayValue?: string;
}) {
  return (
    <div className="flex items-center gap-4">
      <input
        type="range"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        min={min}
        max={max}
        step={step}
        className="flex-1 h-2 rounded-full appearance-none bg-rbai-border accent-rbai-primary cursor-pointer"
      />
      <span className="text-sm font-medium text-rbai-text w-16 text-right">
        {displayValue ?? value}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section save button
// ---------------------------------------------------------------------------

function SaveButton({
  onClick,
  saving,
}: {
  onClick: () => void;
  saving: boolean;
}) {
  return (
    <div className="flex justify-end pt-4 border-t border-rbai-border">
      <button
        onClick={onClick}
        disabled={saving}
        className={cn(
          "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors",
          saving
            ? "bg-rbai-primary/60 text-white cursor-not-allowed"
            : "bg-rbai-primary hover:bg-rbai-primary-dark text-white"
        )}
      >
        {saving ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Save className="h-4 w-4" />
        )}
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section renderers
// ---------------------------------------------------------------------------

function GeneralSection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <FormField label="Business Name" description="The name of your business or organization.">
        <TextInput
          value={data.businessName}
          onChange={(v) => update("businessName", v)}
          placeholder="My Business"
        />
      </FormField>
      <FormField label="Business Description" description="A short description used for context in AI interactions.">
        <TextareaInput
          value={data.businessDesc}
          onChange={(v) => update("businessDesc", v)}
          placeholder="Describe what your business does..."
        />
      </FormField>
      <FormField label="Welcome Message" description="The greeting message sent to new customers.">
        <TextareaInput
          value={data.welcomeMessage}
          onChange={(v) => update("welcomeMessage", v)}
          placeholder="Hello! How can I help you today?"
        />
      </FormField>
      <FormField label="Tone" description="Choose the communication style for AI responses.">
        <SelectInput
          value={data.tone}
          onChange={(v) => update("tone", v)}
          options={[
            { value: "friendly", label: "Friendly" },
            { value: "professional", label: "Professional" },
            { value: "formal", label: "Formal" },
            { value: "technical", label: "Technical" },
          ]}
        />
      </FormField>
      <FormField label="Language" description="Primary language for AI responses. Auto will detect customer language.">
        <SelectInput
          value={data.language}
          onChange={(v) => update("language", v)}
          options={[
            { value: "auto", label: "Auto-detect" },
            { value: "en", label: "English" },
            { value: "tr", label: "Turkish" },
            { value: "de", label: "German" },
            { value: "fr", label: "French" },
            { value: "es", label: "Spanish" },
            { value: "pt", label: "Portuguese" },
            { value: "ar", label: "Arabic" },
            { value: "zh", label: "Chinese" },
            { value: "ja", label: "Japanese" },
          ]}
        />
      </FormField>
    </div>
  );
}

/** Behaviour package: one switch row (same pattern as the kill-switch). */
function BehaviourSwitch({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-rbai-text">{label}</p>
        <p className="text-xs text-rbai-text-light mt-1 max-w-md">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={cn(
          "relative inline-flex h-7 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-rbai-primary/30 focus:ring-offset-2",
          checked ? "bg-rbai-primary" : "bg-rbai-border"
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
            checked ? "translate-x-5" : "translate-x-0"
          )}
        />
      </button>
    </div>
  );
}

function AISection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  // Done-for-you model: the AI provider, model and API key are managed by
  // our team and never exposed in this UI. Only the kill-switch and the
  // response shaping sliders stay customer-facing.
  return (
    <div className="space-y-5">
      {/* Phase 5 (user decision 17): GLOBAL AI kill-switch. OFF = the AI
          stays silent across every conversation (website, all channels,
          social) until turned back on. Per-conversation switches in the
          inbox decide individually when this is ON. */}
      <div
        className={cn(
          "rounded-xl border p-4 flex items-center justify-between gap-4",
          data.aiEnabled !== false
            ? "border-rbai-border bg-rbai-bg/50"
            : "border-amber-300 bg-amber-50"
        )}
      >
        <div>
          <p className="text-sm font-semibold text-rbai-text flex items-center gap-2">
            {data.aiEnabled !== false ? (
              <Bot className="h-4 w-4 text-rbai-primary" />
            ) : (
              <BotOff className="h-4 w-4 text-amber-600" />
            )}
            AI replies {data.aiEnabled !== false ? "enabled" : "DISABLED"} (global kill-switch)
          </p>
          <p className="text-xs text-rbai-text-light mt-1 max-w-md">
            {data.aiEnabled !== false
              ? "The AI replies on every channel where its per-conversation switch is on."
              : "The AI is silent everywhere — website, all channels, social. Your team handles every conversation until you switch it back on."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={data.aiEnabled !== false}
          onClick={() => update("aiEnabled", !(data.aiEnabled !== false))}
          className={cn(
            "relative inline-flex h-7 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-rbai-primary/30 focus:ring-offset-2",
            data.aiEnabled !== false ? "bg-rbai-primary" : "bg-rbai-border"
          )}
        >
          <span
            className={cn(
              "pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
              data.aiEnabled !== false ? "translate-x-5" : "translate-x-0"
            )}
          />
        </button>
      </div>
      {/* Leg E: business-set takeover auto-revert timer. 0 = never —
          a takeover lasts until staff hand it back. PROPOSAL wording. */}
      <FormField
        label="Human takeover auto-revert (minutes)"
        description="When a team member takes over a chat, the AI automatically resumes after this many minutes. 0 means never — a takeover lasts until someone hands it back."
      >
        <NumberInput
          value={data.takeoverAutoRevertMinutes || 0}
          onChange={(v) =>
            update(
              "takeoverAutoRevertMinutes",
              Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
            )
          }
          min={0}
          max={10080}
        />
      </FormField>
      <div className="p-4 rounded-lg bg-rbai-primary-50/50 border border-rbai-primary/20">
        <p className="text-sm font-semibold text-rbai-text flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-rbai-primary" />
          Managed by our team — no API key needed from you
        </p>
        <p className="text-sm text-rbai-text-light mt-2">
          Your AI runs on Ride Bangla&apos;s own AI connection. You never need
          to find, buy or paste an API key, and there is nothing technical to
          set up — our team manages the AI models and connection for you. If
          anything ever needs changing, apply from{" "}
          <Link
            href="/setup-application"
            className="text-rbai-primary font-medium hover:underline"
          >
            Done-for-You Setup
          </Link>{" "}
          and we&apos;ll handle it.
        </p>
      </div>
      <FormField label="Max Tokens" description="Maximum number of tokens per AI response.">
        <SliderInput
          value={data.maxTokens}
          onChange={(v) => update("maxTokens", v)}
          min={256}
          max={8192}
          step={256}
          displayValue={data.maxTokens.toLocaleString()}
        />
      </FormField>
      <FormField label="Temperature" description="Controls randomness. Lower values make responses more focused, higher values more creative.">
        <SliderInput
          value={data.temperature}
          onChange={(v) => update("temperature", v)}
          min={0}
          max={2}
          step={0.1}
          displayValue={data.temperature.toFixed(1)}
        />
      </FormField>
      {/* Behaviour package (owner directive 2026-10-21): how the agent
          treats customers between answers — polite review requests after
          successful help, and proactive follow-ups. Defaults are ON with
          conservative timing; every business can shape or stop them. */}
      <div className="rounded-xl border border-rbai-border bg-rbai-bg/50 p-4 space-y-5">
        <p className="text-sm font-semibold text-rbai-text flex items-center gap-2">
          <HeartHandshake className="h-4 w-4 text-rbai-primary" />
          Customer care behaviour
        </p>
        <BehaviourSwitch
          label="Ask happy customers for a review"
          description="After a genuinely successful conversation (an order placed, a problem solved, a clearly happy ending) the agent politely asks for a review — at most once per customer every 30 days, and never after an unhappy or unresolved conversation."
          checked={data.reviewRequestsEnabled !== false}
          onToggle={() =>
            update("reviewRequestsEnabled", !(data.reviewRequestsEnabled !== false))
          }
        />
        <FormField
          label="Review link"
          description="Where the review request sends customers — for example your Google review link. Leave empty to use your main website."
        >
          <TextInput
            value={data.reviewUrl || ""}
            onChange={(v) => update("reviewUrl", v)}
            placeholder="https://…"
          />
        </FormField>
        <BehaviourSwitch
          label="Proactive follow-ups"
          description="The agent checks in after an order and sends one polite message when a conversation goes quiet. Reminders a customer asked for are always sent."
          checked={data.followUpsEnabled !== false}
          onToggle={() =>
            update("followUpsEnabled", !(data.followUpsEnabled !== false))
          }
        />
        {/* Leg I: delivered-order review request. PROPOSAL wording
          for owner approval (standing no-invented-copy rule). OFF
          until the tenant switches it on; when on, one review
          request per delivered order goes one day after delivery
          is known, carrying the review link above, and only to
          orders with a linked chat. */}
        <BehaviourSwitch
          label="Ask for a review after delivery"
          description="One day after a delivered order, send the customer a review request with your review link above — only for orders placed in a chat, and only once per order. Stays off until you switch it on."
          checked={data.orderReviewRequestsEnabled === true}
          onToggle={() =>
            update("orderReviewRequestsEnabled", !(data.orderReviewRequestsEnabled === true))
          }
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Order check-in after">
            <SelectInput
              value={String(data.followUpOrderCheckInHours || 24)}
              onChange={(v) => update("followUpOrderCheckInHours", Number(v))}
              options={[
                { value: "6", label: "6 hours" },
                { value: "12", label: "12 hours" },
                { value: "24", label: "24 hours" },
                { value: "48", label: "48 hours" },
                { value: "72", label: "72 hours" },
              ]}
            />
          </FormField>
          <FormField label="Revive a quiet conversation after">
            <SelectInput
              value={String(data.followUpDroppedHours || 48)}
              onChange={(v) => update("followUpDroppedHours", Number(v))}
              options={[
                { value: "24", label: "24 hours" },
                { value: "48", label: "48 hours" },
                { value: "72", label: "72 hours" },
                { value: "120", label: "5 days" },
                { value: "168", label: "7 days" },
              ]}
            />
          </FormField>
        </div>
      </div>
    </div>
  );
}

// Done-for-you note shown in every service-credential section: the customer
// never HAS to do this setup themselves — our team does it for them.
function TeamSetupNote() {
  return (
    <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200">
      <p className="text-sm text-emerald-900">
        <span className="font-semibold">Prefer hands-off?</span> You don&apos;t
        need to set any of this up yourself. Apply from{" "}
        <Link
          href="/setup-application"
          className="font-medium underline hover:no-underline"
        >
          Done-for-You Setup
        </Link>{" "}
        and our team will connect it for you.
      </p>
    </div>
  );
}

function VoiceSection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="p-4 rounded-lg bg-rbai-primary-50/50 border border-rbai-primary/20">
        <p className="text-sm text-rbai-text">
          Connect your ElevenLabs account to enable AI-powered voice responses for phone calls.
        </p>
      </div>
      <TeamSetupNote />
      <FormField label="API Key" description="Your ElevenLabs API key for text-to-speech.">
        <PasswordInput
          value={data.elevenLabsKey}
          onChange={(v) => update("elevenLabsKey", v)}
          placeholder="Enter your ElevenLabs API key"
        />
      </FormField>
      <FormField label="Voice ID" description="The ElevenLabs voice ID to use for speech synthesis.">
        <TextInput
          value={data.elevenLabsVoice}
          onChange={(v) => update("elevenLabsVoice", v)}
          placeholder="e.g. 21m00Tcm4TlvDq8ikWAM"
        />
      </FormField>
    </div>
  );
}

function PhoneSection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="p-4 rounded-lg bg-rbai-primary-50/50 border border-rbai-primary/20">
        <p className="text-sm text-rbai-text">
          Configure Twilio to enable phone call support. You will need an active Twilio account with a phone number.
        </p>
      </div>
      <TeamSetupNote />
      <FormField label="Account SID" description="Your Twilio Account SID from the dashboard.">
        <PasswordInput
          value={data.twilioSid}
          onChange={(v) => update("twilioSid", v)}
          placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
        />
      </FormField>
      <FormField label="Auth Token" description="Your Twilio authentication token.">
        <PasswordInput
          value={data.twilioToken}
          onChange={(v) => update("twilioToken", v)}
          placeholder="Enter your Twilio auth token"
        />
      </FormField>
      <FormField label="Phone Number" description="Your Twilio phone number in E.164 format.">
        <TextInput
          value={data.twilioPhone}
          onChange={(v) => update("twilioPhone", v)}
          placeholder="+1234567890"
        />
      </FormField>
    </div>
  );
}

function EmailSection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  return (
    <div className="space-y-6">
      <TeamSetupNote />
      {/* SMTP */}
      <div>
        <h4 className="text-sm font-semibold text-rbai-text mb-4 flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-rbai-primary" />
          Outgoing Mail (SMTP)
        </h4>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="SMTP Host">
              <TextInput
                value={data.smtpHost}
                onChange={(v) => update("smtpHost", v)}
                placeholder="smtp.gmail.com"
              />
            </FormField>
            <FormField label="SMTP Port">
              <NumberInput
                value={data.smtpPort}
                onChange={(v) => update("smtpPort", v)}
                min={1}
                max={65535}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Username">
              <TextInput
                value={data.smtpUser}
                onChange={(v) => update("smtpUser", v)}
                placeholder="your@email.com"
              />
            </FormField>
            <FormField label="Password">
              <PasswordInput
                value={data.smtpPass}
                onChange={(v) => update("smtpPass", v)}
                placeholder="Enter SMTP password"
              />
            </FormField>
          </div>
          <FormField label="From Address" description="The email address that will appear as the sender.">
            <TextInput
              value={data.smtpFrom}
              onChange={(v) => update("smtpFrom", v)}
              placeholder="support@yourbusiness.com"
            />
          </FormField>
        </div>
      </div>

      {/* IMAP */}
      <div>
        <h4 className="text-sm font-semibold text-rbai-text mb-4 flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-rbai-primary" />
          Incoming Mail (IMAP)
        </h4>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="IMAP Host">
              <TextInput
                value={data.imapHost}
                onChange={(v) => update("imapHost", v)}
                placeholder="imap.gmail.com"
              />
            </FormField>
            <FormField label="IMAP Port">
              <NumberInput
                value={data.imapPort}
                onChange={(v) => update("imapPort", v)}
                min={1}
                max={65535}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Username">
              <TextInput
                value={data.imapUser}
                onChange={(v) => update("imapUser", v)}
                placeholder="your@email.com"
              />
            </FormField>
            <FormField label="Password">
              <PasswordInput
                value={data.imapPass}
                onChange={(v) => update("imapPass", v)}
                placeholder="Enter IMAP password"
              />
            </FormField>
          </div>
        </div>
      </div>
    </div>
  );
}

function WhatsAppSection({
  data,
  update,
}: {
  data: SettingsData;
  update: (field: keyof SettingsData, value: string | number | boolean) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="p-4 rounded-lg bg-rbai-primary-50/50 border border-rbai-primary/20">
        <p className="text-sm text-rbai-text">
          Choose between WhatsApp Web (free, requires QR scan) or the official WhatsApp Business API (paid, more reliable).
        </p>
      </div>
      <TeamSetupNote />
      <FormField label="Connection Mode" description="Select how the agent connects to WhatsApp.">
        <SelectInput
          value={data.whatsappMode}
          onChange={(v) => update("whatsappMode", v)}
          options={[
            { value: "web", label: "WhatsApp Web" },
            { value: "api", label: "WhatsApp Business API" },
          ]}
        />
      </FormField>
      {data.whatsappMode === "api" && (
        <>
          <FormField label="API Key" description="Your WhatsApp Business API key.">
            <PasswordInput
              value={data.whatsappApiKey}
              onChange={(v) => update("whatsappApiKey", v)}
              placeholder="Enter your WhatsApp API key"
            />
          </FormField>
          <FormField label="Phone Number" description="Your WhatsApp Business phone number in E.164 format.">
            <TextInput
              value={data.whatsappPhone}
              onChange={(v) => update("whatsappPhone", v)}
              placeholder="+1234567890"
            />
          </FormField>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main settings page
// ---------------------------------------------------------------------------

const defaultSettings: SettingsData = {
  businessName: "My Business",
  businessDesc: "",
  welcomeMessage: "Hello! How can I help you today?",
  tone: "friendly",
  language: "auto",
  aiProvider: "openai",
  aiModel: "gpt-4o-mini",
  aiApiKey: "",
  maxTokens: 2048,
  temperature: 0.7,
  elevenLabsKey: "",
  elevenLabsVoice: "",
  twilioSid: "",
  twilioToken: "",
  twilioPhone: "",
  smtpHost: "",
  smtpPort: 587,
  smtpUser: "",
  smtpPass: "",
  smtpFrom: "",
  imapHost: "",
  imapPort: 993,
  imapUser: "",
  imapPass: "",
  whatsappMode: "web",
  whatsappApiKey: "",
  whatsappPhone: "",
  aiEnabled: true,
  reviewRequestsEnabled: true,
  followUpsEnabled: true,
  reviewUrl: "",
  followUpOrderCheckInHours: 24,
  followUpDroppedHours: 48,
  takeoverAutoRevertMinutes: 0,
  orderReviewRequestsEnabled: false,
};

export default function SettingsPage() {
  const [data, setData] = useState<SettingsData>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<SectionKey>("general");
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Deep links from the sidebar (e.g. /settings?tab=websites).
  useEffect(() => {
    try {
      const wanted = new URLSearchParams(window.location.search).get("tab");
      const hit = tabs.find((x) => x.key === wanted);
      if (hit) setActiveTab(hit.key as SectionKey);
    } catch {
      /* default tab */
    }
  }, []);

  const addToast = useCallback((type: "success" | "error", message: string) => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    // FIX (2026-11-03, setup-data): carry ?business=<slug> (same
    // BUSINESS_REQUIRED fault as the checklist — without it a Super
    // Admin with several active businesses read only the page's
    // "My Business"/"" defaults, never the real row, and saves 400ed).
    fetch(withBusinessParam("/api/settings"))
      .then((r) => r.json())
      .then((settings) => {
        const merged = { ...defaultSettings };
        for (const key of Object.keys(merged) as (keyof SettingsData)[]) {
          if (settings[key] !== undefined && settings[key] !== null) {
            (merged as Record<string, unknown>)[key] = settings[key];
          }
        }
        setData(merged);
      })
      .catch(() => addToast("error", "Failed to load settings"))
      .finally(() => setLoading(false));
  }, [addToast]);

  const update = (field: keyof SettingsData, value: string | number | boolean) => {
    setData((prev) => ({ ...prev, [field]: value }));
  };

  const saveSection = async () => {
    setSaving(true);
    try {
      const fields = sectionFields[activeTab];
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        payload[f] = data[f];
      }

      const res = await fetch(withBusinessParam("/api/settings"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Save failed");
      addToast("success", "Settings saved successfully");
    } catch {
      addToast("error", "Failed to save settings. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const sectionRenderers: Record<SectionKey, React.ReactNode> = {
    general: <GeneralSection data={data} update={update} />,
    ai: <AISection data={data} update={update} />,
    voice: <VoiceSection data={data} update={update} />,
    phone: <PhoneSection data={data} update={update} />,
    email: <EmailSection data={data} update={update} />,
    whatsapp: <WhatsAppSection data={data} update={update} />,
    websites: <WebsitesManager />,
  };

  if (loading) {
    return (
      <>
        <Header title="Settings" description="Configure your Ride Bangla AI Agent instance" />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-rbai-primary" />
        </div>
      </>
    );
  }

  return (
    <>
      <Header title="Settings" description="Configure your Ride Bangla AI Agent instance" />
      <div className="flex-1 overflow-auto p-6">
        <div className="max-w-4xl mx-auto">
          {/* Tab navigation */}
          <div className="flex gap-1 p-1 bg-rbai-bg rounded-xl border border-rbai-border mb-6 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
                    isActive
                      ? "bg-rbai-surface text-rbai-primary shadow-sm"
                      : "text-rbai-text-light hover:text-rbai-text hover:bg-rbai-surface/50"
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Section content */}
          <div className="bg-rbai-surface rounded-xl border border-rbai-border p-6 space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-rbai-text">
                {tabs.find((t) => t.key === activeTab)?.label}
              </h3>
              <p className="text-sm text-rbai-text-light mt-0.5">
                {activeTab === "general" &&
                  "Configure your business identity and communication preferences."}
                {activeTab === "ai" &&
                  "Your AI is managed by our team — no keys or setup needed from you."}
                {activeTab === "voice" &&
                  "Configure text-to-speech for voice-based support channels."}
                {activeTab === "phone" &&
                  "Connect your Twilio account for phone call handling."}
                {activeTab === "email" &&
                  "Set up email sending and receiving for support tickets."}
                {activeTab === "whatsapp" &&
                  "Configure WhatsApp integration for messaging support."}
                {activeTab === "websites" &&
                  "Add all your websites so your agent learns your business — or apply to have one built."}
              </p>
            </div>

            {sectionRenderers[activeTab]}

            {activeTab !== "websites" && (
              <SaveButton onClick={saveSection} saving={saving} />
            )}
          </div>
        </div>
      </div>

      <ToastContainer toasts={toasts} />
    </>
  );
}
