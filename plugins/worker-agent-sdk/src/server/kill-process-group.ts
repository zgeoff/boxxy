// Kills every process of the group that the process leads. A group that has already ended is fine.
export function killProcessGroup(pid: number): void {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (!(Error.isError(error) && 'code' in error && error.code === 'ESRCH')) {
      throw error;
    }
  }
}
