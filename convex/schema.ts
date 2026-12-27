import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";

export const roles = v.union(
  v.literal("super_admin"),
  v.literal("tenant_admin"),
  v.literal("clinic_manager"),
  v.literal("dentist"),
  v.literal("call_centre_agent"),
  v.literal("receptionist"),
  v.literal("auditor"),
  v.literal("viewer"),
);

// A dentist's structured findings on an inference run (services/inference/inference_runs.py FINDING_LABELS).
export const dentistFindings = v.object({
  missing: v.array(v.string()),
  caries: v.array(v.string()),
  impacted: v.array(v.string()),
  periapical: v.array(v.string()),
  restored: v.array(v.string()),
  rootCanal: v.array(v.string()),
  pontic: v.array(v.string()),
  relabel: v.record(v.string(), v.string()),
});

export default defineSchema({
  ...authTables,

  tenants: defineTable({
    name: v.string(),
    slug: v.string(),
    status: v.union(v.literal("active"), v.literal("suspended")),
    settings: v.object({
      currency: v.string(),
      country: v.string(),
    }),
    // "YYYY-MM" the tenant first onboarded, for month-over-month growth
    // stats. Falls back to the month the row was created if unset.
    onboardedMonth: v.optional(v.string()),
  }).index("by_slug", ["slug"]),

  clinics: defineTable({
    tenantId: v.id("tenants"),
    name: v.string(),
    address: v.optional(v.string()),
  }).index("by_tenant", ["tenantId"]),

  // Extends the authTables.users table (name/email/image/etc. come from
  // Convex Auth) with the app-level fields RBAC and multi-tenancy need.
  users: defineTable({
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    image: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),

    tenantId: v.optional(v.id("tenants")),
    clinicId: v.optional(v.id("clinics")),
    role: v.optional(roles),
    status: v.optional(v.union(v.literal("active"), v.literal("invited"), v.literal("disabled"))),

    // Enterprise registration details, captured at sign-up for sales/onboarding follow-up.
    company: v.optional(v.string()),
    preferredContactTime: v.optional(
      v.union(v.literal("morning"), v.literal("afternoon"), v.literal("evening"), v.literal("anytime")),
    ),
    notes: v.optional(v.string()),
  })
    .index("email", ["email"])
    .index("phone", ["phone"])
    .index("by_tenant", ["tenantId"]),

  patients: defineTable({
    tenantId: v.id("tenants"),
    clinicId: v.id("clinics"),
    name: v.string(),
    dateOfBirth: v.optional(v.string()),
    externalRef: v.optional(v.string()),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_clinic", ["clinicId"]),

  cases: defineTable({
    tenantId: v.id("tenants"),
    clinicId: v.id("clinics"),
    patientId: v.id("patients"),
    createdByUserId: v.id("users"),
    status: v.union(
      v.literal("uploaded"),
      v.literal("queued"),
      v.literal("processing"),
      v.literal("review_pending"),
      v.literal("approved"),
      v.literal("rejected"),
    ),
    version: v.number(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_clinic", ["clinicId"])
    .index("by_patient", ["patientId"]),

  images: defineTable({
    tenantId: v.id("tenants"),
    caseId: v.id("cases"),
    storageId: v.id("_storage"),
    imageType: v.union(v.literal("panoramic"), v.literal("periapical"), v.literal("bitewing")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_case", ["caseId"]),

  aiJobs: defineTable({
    tenantId: v.id("tenants"),
    caseId: v.id("cases"),
    imageId: v.id("images"),
    model: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("succeeded"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    // "YYYY-MM" the job succeeded, for scans-processed-by-month stats.
    completedMonth: v.optional(v.string()),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_case", ["caseId"])
    .index("by_status", ["status"]),

  reports: defineTable({
    tenantId: v.id("tenants"),
    caseId: v.id("cases"),
    aiJobId: v.id("aiJobs"),
    model: v.string(),
    modelVersion: v.string(),
    findings: v.array(
      v.object({
        fdiNumber: v.optional(v.string()),
        label: v.string(),
        bbox: v.array(v.number()),
        confidence: v.number(),
      }),
    ),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_case", ["caseId"]),

  pricingRules: defineTable({
    tenantId: v.id("tenants"),
    treatmentCode: v.string(),
    treatmentName: v.string(),
    unitPrice: v.number(),
    currency: v.string(),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_treatment", ["tenantId", "treatmentCode"]),

  quotations: defineTable({
    tenantId: v.id("tenants"),
    caseId: v.id("cases"),
    lineItems: v.array(
      v.object({
        treatmentCode: v.string(),
        treatmentName: v.string(),
        quantity: v.number(),
        unitPrice: v.number(),
        total: v.number(),
        mandatory: v.boolean(),
      }),
    ),
    currency: v.string(),
    vatRate: v.number(),
    discount: v.optional(v.number()),
    total: v.number(),
    pdfStorageId: v.optional(v.id("_storage")),
    status: v.union(v.literal("draft"), v.literal("sent"), v.literal("accepted"), v.literal("rejected")),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_case", ["caseId"]),

  auditLogs: defineTable({
    tenantId: v.id("tenants"),
    userId: v.optional(v.id("users")),
    action: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    metadata: v.optional(v.any()),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_entity", ["entityType", "entityId"]),

  // The usage license a system admin configures per tenant: the per-scan
  // charge billed every time an AI job completes for that clinic.
  tenantLicenses: defineTable({
    tenantId: v.id("tenants"),
    scanPrice: v.number(),
    currency: v.string(),
    status: v.union(v.literal("active"), v.literal("suspended")),
    updatedByUserId: v.id("users"),
  }).index("by_tenant", ["tenantId"]),

  // One row per billed scan (an aiJob that succeeded), snapshotting the
  // license price at the time so later price changes don't rewrite history.
  scanCharges: defineTable({
    tenantId: v.id("tenants"),
    aiJobId: v.id("aiJobs"),
    caseId: v.id("cases"),
    unitPrice: v.number(),
    currency: v.string(),
    billingMonth: v.string(), // "YYYY-MM"
    invoiceId: v.id("invoices"),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_month", ["tenantId", "billingMonth"])
    .index("by_aiJob", ["aiJobId"]),

  // One invoice per tenant per calendar month, accumulated as scans are billed.
  invoices: defineTable({
    tenantId: v.id("tenants"),
    billingMonth: v.string(), // "YYYY-MM"
    scanCount: v.number(),
    amount: v.number(),
    currency: v.string(),
    status: v.union(v.literal("outstanding"), v.literal("paid"), v.literal("void")),
    paidAt: v.optional(v.number()),
  })
    .index("by_tenant", ["tenantId"])
    .index("by_tenant_month", ["tenantId", "billingMonth"])
    .index("by_status", ["status"]),

  // Inference runs made from the Streamlit QA viewer (services/inference/
  // streamlit_app.py), for comparing model versions. Internal, not tenant data:
  // written and read only through the secret-protected routes in inferenceRuns.ts.
  // Each X-ray is stored once, keyed by the sha256 of its bytes.
  inferenceSamples: defineTable({
    sha256: v.string(),
    storageId: v.id("_storage"),
    filename: v.string(),
  }).index("by_sha256", ["sha256"]),

  inferenceRuns: defineTable({
    runId: v.string(),
    ranAt: v.number(),
    mode: v.string(), // "tooth_detection" | "landmarks" | "full_assessment"
    source: v.string(), // where the X-ray came from, e.g. "Validation set" / "Upload"
    filename: v.string(),
    sampleSha256: v.string(),
    // services/inference/model_version.py's id and the components it's built from.
    modelVersion: v.string(),
    modelVersionComponents: v.any(),
    // Checkpoint paths and thresholds in effect (inference_runs.py's current_settings).
    settings: v.any(),
    durationS: v.number(),
    // Counts for list views, so they don't need to load outputs.
    teethCount: v.number(),
    missingCount: v.number(),
    uncertainCount: v.number(),
    // Detections, missing/uncertain teeth, review flags and landmarks as returned;
    // absent for a failed run, which has error instead.
    outputs: v.optional(v.any()),
    error: v.optional(v.string()),
    // A dentist's comment on a run: a copy of that run's row (same sample, model
    // version, settings and outputs) with the comment added. commentOnRunId is the
    // runId of the run commented on. Not counted as a run in inferenceVersions.
    dentistComment: v.optional(v.string()),
    commentOnRunId: v.optional(v.string()),
    // Findings she marked on the comment form, in TRUE FDI numbers (empty list =
    // none marked); relabel maps a number the model showed to the real one.
    dentistFindings: v.optional(dentistFindings),
  })
    .index("by_runId", ["runId"])
    .index("by_modelVersion_and_ranAt", ["modelVersion", "ranAt"])
    .index("by_modelVersion_and_sampleSha256", ["modelVersion", "sampleSha256"])
    .index("by_sampleSha256", ["sampleSha256"]),

  // Treatment plan a dentist saved for a run, with the per-tooth findings it was built
  // from. One per run (saving again replaces it). Written through the secret-protected
  // route in inferenceRuns.ts (services/inference/inference_runs.py save_treatment_plan).
  treatmentPlans: defineTable({
    runId: v.string(),
    sampleSha256: v.string(),
    modelVersion: v.string(),
    savedAt: v.number(),
    currency: v.string(),
    priceListNote: v.string(),
    findings: v.array(
      v.object({
        fdi: v.string(),
        status: v.optional(v.string()),
        findings: v.array(v.string()),
        review_findings: v.array(v.string()),
        scores: v.record(v.string(), v.number()),
      }),
    ),
    lines: v.array(
      v.object({
        phase: v.string(),
        tooth: v.string(),
        code: v.string(),
        procedure: v.string(),
        reason: v.string(),
        price: v.number(),
        conditional: v.boolean(),
        included: v.boolean(),
      }),
    ),
    totalPlanned: v.number(),
    totalConditional: v.number(),
  })
    .index("by_runId", ["runId"])
    .index("by_sampleSha256", ["sampleSha256"]),

  // Running totals per model version, updated with each inferenceRuns insert, so
  // the version list doesn't scan every run.
  inferenceVersions: defineTable({
    modelVersion: v.string(),
    runs: v.number(),
    failed: v.number(),
    samples: v.number(), // distinct X-rays
    modes: v.array(v.string()),
    firstRanAt: v.number(),
    lastRanAt: v.number(),
    // Over succeeded runs only.
    totalDurationS: v.number(),
    totalTeeth: v.number(),
    // Dentist comment rows on this version's runs (absent on versions logged before comments existed).
    comments: v.optional(v.number()),
    modelVersionComponents: v.any(),
  })
    .index("by_modelVersion", ["modelVersion"])
    .index("by_lastRanAt", ["lastRanAt"]),
});
