import type { ReactDoctorConfig } from "react-doctor/api";

export default {
  scope: "full",
  blocking: "warning",
  respectInlineDisables: false,
  share: false,
  supplyChain: { enabled: false },
} satisfies ReactDoctorConfig;
