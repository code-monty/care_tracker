import { getBackupStatusSummary } from "@/lib/data/backup";
import BackupWorkspace from "./backup-workspace";

export default async function AdminBackupPage() {
  const { lastExports } = await getBackupStatusSummary();
  return <BackupWorkspace initialLastExports={lastExports} />;
}
