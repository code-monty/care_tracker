import { exportBackupCsvResponse } from "@/lib/data/backup";

export async function GET() {
  return exportBackupCsvResponse("appointments");
}
