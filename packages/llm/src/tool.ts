import type Anthropic from "@anthropic-ai/sdk";

export const EXTRACT_TOOL: Anthropic.Tool = {
  name: "extract_clinical_data",
  description: "Extract structured clinical data from a doctor-patient transcript",
  input_schema: {
    type: "object" as const,
    required: ["chief_complaint", "vitals", "medications", "diagnoses", "plan", "follow_up"],
    additionalProperties: false,
    properties: {
      chief_complaint: {
        type: "string",
        description: "Primary reason for the visit",
      },
      vitals: {
        type: "object",
        required: ["bp", "hr", "temp_f", "spo2"],
        additionalProperties: false,
        properties: {
          bp: { type: ["string", "null"] },
          hr: { type: ["number", "null"] },
          temp_f: { type: ["number", "null"] },
          spo2: { type: ["number", "null"] },
        },
      },
      medications: {
        type: "array",
        items: {
          type: "object",
          required: ["name", "dose", "frequency", "route"],
          additionalProperties: false,
          properties: {
            name: { type: "string" },
            dose: { type: "string" },
            frequency: { type: "string" },
            route: { type: "string" },
          },
        },
      },
      diagnoses: {
        type: "array",
        items: {
          type: "object",
          required: ["description"],
          additionalProperties: false,
          properties: {
            description: { type: "string" },
            icd10: { type: "string" },
          },
        },
      },
      plan: {
        type: "array",
        items: { type: "string" },
      },
      follow_up: {
        type: "object",
        required: ["interval_days", "reason"],
        additionalProperties: false,
        properties: {
          interval_days: { type: ["integer", "null"] },
          reason: { type: ["string", "null"] },
        },
      },
    },
  },
};
