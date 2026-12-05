import { defineRig } from '@zgeoff/rig';

// The heavy lane runs the tests that bundle or compile the whole CLI, or start the whole server
// with the CLI on it. Each grows its process by 100 to 210 MiB, past rig's default 100 MiB test
// memory limit, so the lane gets its own, and unit tests keep the default.
export default defineRig({
  lanes: { heavy: { suffix: '.heavy', limit: '5s', testMemory: '300M' } },
});
