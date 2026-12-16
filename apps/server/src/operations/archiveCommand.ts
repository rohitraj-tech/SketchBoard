import mongoose from 'mongoose';
import { ArchiveError, archiveKey, backupDatabase, restoreDatabase } from './archive.js';
import { log } from '../config/logger.js';

// Operator-only entry point. No HTTP route or default application database
// fallback, and no keys, URIs or passwords in command-line arguments.
async function run() {
  const [, , mode, filename] = process.argv;
  if ((mode !== 'backup' && mode !== 'restore') || !filename?.endsWith('.sbdb'))
    throw new ArchiveError('Expected backup or restore and a .sbdb path.');
  const uri = mode === 'backup' ? process.env.BACKUP_SOURCE_URI : process.env.RESTORE_TARGET_URI;
  if (!uri) throw new ArchiveError('Missing operator database URI.');
  const key = archiveKey(process.env.BACKUP_KEY_HEX);
  // Disable implicit collection creation so even an invalid archive cannot touch
  // the target before its authentication tag and destination checks pass.
  const connection = mongoose.createConnection(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await connection.asPromise();
    if (mode === 'backup') {
      await backupDatabase(connection, filename, key);
      log('info', 'database_backup_completed');
    } else {
      const capturedAt = await restoreDatabase(connection, filename, key);
      log('info', 'database_restore_completed', { capturedAt: capturedAt.toISOString() });
    }
  } finally {
    await connection.close();
  }
}

try {
  await run();
} catch (error) {
  // Driver errors may contain connection details. Only disclose their category.
  log('error', 'archive_command_failed', {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    message:
      error instanceof ArchiveError
        ? error.message
        : (error as NodeJS.ErrnoException)?.code === 'EEXIST'
          ? 'Backup already exists. Use a new path.'
          : 'Check database connectivity, privileges and file access.',
  });
  process.exitCode = 1;
}
