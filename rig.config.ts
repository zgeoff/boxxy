import { defineRig } from '@zgeoff/rig';

// The build lane runs the tests that make Bun bundle or compile the whole CLI. Each grows its
// process by up to about 210 MiB, past rig's default 100 MiB test memory limit, so the lane gets
// its own, and unit tests keep the default.
export default defineRig({
  lanes: { build: { suffix: '.build', limit: '5s', testMemory: '300M' } },
});
