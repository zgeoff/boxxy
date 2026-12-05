import { defineRig } from '@zgeoff/rig';

// Two unit tests load the whole verify CLI or compile the real CLI, and each grows its process by
// up to about 210 MiB, past rig's default 100 MiB test memory limit.
export default defineRig({
  lanes: { unit: { testMemory: '300M' } },
});
