export const I18NNAMESPACE = "care_nhcx_fe";

/** Every plugin root and portal carries this class; plugin CSS is scoped to it. */
export const SCOPE_CLASS = "nhcx-container";

export const CLAIM_ITEM_CATEGORIES = [
  {
    code: "100000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Room & Nursing Charges",
  },
  {
    code: "200000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "ICU Charges",
  },
  {
    code: "300000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "OT Charges",
  },
  {
    code: "400000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Medicine & Consumables Charges",
  },
  {
    code: "500000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Professional Fees Charges",
  },
  {
    code: "600000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Investigation Charges",
  },
  {
    code: "700000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Ambulance Charges",
  },
  {
    code: "800000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Miscellaneous Charges",
  },
  {
    code: "900000",
    system: "https://irdai.gov.in/benefit-billing-group-code",
    display: "Provider Package Charges",
  },
  {
    code: "HBP",
    system: "https://pmjay.gov.in/benefit-billing-group-code",
    display: "NHA Package Charges",
  },
] as const;

export const DEFAULT_ALLOWED_EXTENSIONS = [
  "image/*",
  "video/*",
  "audio/*",
  "text/plain",
  "text/csv",
  "application/rtf",
  "application/msword",
  "application/vnd.oasis.opendocument.text",
  "application/pdf",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet,application/pdf",
] as const;

export interface ClaimFileTemplate {
  label: string;
  description?: string;
  url: string;
}

export const CLAIM_FILE_TEMPLATES: ClaimFileTemplate[] = [
  {
    label: "Discharge Feedback Form",
    description: "Patient feedback to be collected at discharge.",
    url: "https://nha.gov.in/img/resources/Discharge-Feedback-Form.pdf",
  },
];
