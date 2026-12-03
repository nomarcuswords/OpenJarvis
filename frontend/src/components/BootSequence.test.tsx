import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./Chat/HudOrb', () => ({ HudOrb: () => null }));

import { BootSequence } from './BootSequence';

describe('BootSequence', () => {
  it('renders an accessible, skippable overlay without running probes during render', () => {
    const run = vi.fn(() => new Promise<never>(() => {}));
    const html = renderToStaticMarkup(
      <BootSequence onDone={() => {}} checks={() => [{ label: 'API SERVER', run }]} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('PRESS ANY KEY TO SKIP');
    expect(html).toContain('INITIALIZING 0%');
    // Probes start in an effect, never during render.
    expect(run).not.toHaveBeenCalled();
  });
});
