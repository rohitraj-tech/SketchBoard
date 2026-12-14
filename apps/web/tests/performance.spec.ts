import { expect, test } from '@playwright/test';

/** Fixed scenes and viewport compare both paths on the same browser and hardware. */
test('reproducible canvas rendering benchmark and pixel correctness', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto('/');
  await page.getByText('Performance debug').click();
  await expect(page.locator('.performance-panel output')).toContainText('Mode:');
  const results = await page.evaluate(async () => {
    const load = new Function('path', 'return import(path)');
    const { render } = await load('/src/engine/render.ts');
    const { createScaleRenderer } = await load('/src/engine/scalecanvas.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 500;
    const ctx = canvas.getContext('2d')!;
    const view = { origin: { x: 500, y: 250 }, zoom: 1 };
    const report = [];
    for (const count of [500, 2000, 5000]) {
      const elements = Array.from({ length: count }, (_, i) => {
        const x = (i % 50) * 100 - 500,
          y = Math.floor(i / 50) * 100 - 200;
        return { id: String(i), kind: 'rectangle', start: { x, y }, end: { x: x + 40, y: y + 40 } };
      });
      const scene = { version: 1, elements };
      const renderer = createScaleRenderer();
      const coldStart = performance.now();
      renderer.render(ctx, scene, view, 1, null, false);
      const coldMs = performance.now() - coldStart;
      const measure = (optimized: boolean) => {
        const samples: number[] = [];
        let metrics;
        for (let i = 0; i < 120; i++) {
          const start = performance.now();
          if (optimized) metrics = renderer.render(ctx, scene, view, 1, null, false);
          else render(ctx, scene, view, 1, null, false);
          if (i >= 20) samples.push(performance.now() - start);
        }
        samples.sort((a, b) => a - b);
        return { medianMs: samples[49], p95Ms: samples[94], metrics };
      };
      const baseline = measure(false),
        optimized = measure(true);
      report.push({ elements: count, baseline, optimized, coldMs });
    }
    // Compare all output bytes for transformed ink, routed arrows, text and an eraser in z-order.
    const scene = {
      version: 1,
      elements: [
        ...Array.from({ length: 120 }, (_, i) => ({
          id: String(i),
          kind: 'rectangle',
          start: { x: 10000 + i * 100, y: 10000 },
          end: { x: 10040 + i * 100, y: 10040 },
        })),
        {
          id: 'box',
          kind: 'rectangle',
          start: { x: -80, y: -60 },
          end: { x: 80, y: 60 },
          matrix: [1, 0.2, 0.3, 1, 0, 0],
        },
        {
          id: 'arrow',
          kind: 'arrow',
          start: { x: -100, y: 0 },
          route: [{ x: 0, y: -100 }],
          end: { x: 100, y: 0 },
        },
        {
          id: 'text',
          kind: 'text',
          start: { x: 0, y: 0 },
          end: { x: 0, y: 0 },
          text: 'ScaleCanvas text',
        },
        {
          id: 'erase',
          kind: 'eraser',
          start: { x: -30, y: 0 },
          end: { x: 30, y: 0 },
          points: [
            { x: -30, y: 0 },
            { x: 30, y: 0 },
          ],
        },
        { id: 'later', kind: 'ellipse', start: { x: -10, y: -10 }, end: { x: 10, y: 10 } },
        {
          id: 'long-stroke',
          kind: 'pencil',
          start: { x: 0, y: 100 },
          end: { x: 8000, y: 100 },
          points: [{ x: 8000, y: 100 }],
        },
      ],
    };
    render(ctx, scene, view, 1, null, false);
    const expected = canvas.toDataURL();
    const renderer = createScaleRenderer();
    renderer.render(ctx, scene, view, 1, null, false);
    const pixelsEqual = expected === canvas.toDataURL();
    // A fresh snapshot must rebuild the index, so a moved element becomes visible immediately.
    const moved = {
      ...scene,
      elements: scene.elements.map((s) =>
        s.id === '0' ? { ...s, start: { x: -50, y: -50 }, end: { x: 50, y: 50 } } : s,
      ),
    };
    render(ctx, moved, view, 1, null, false);
    const movedExpected = canvas.toDataURL();
    renderer.render(ctx, moved, view, 1, null, false);
    return {
      browser: navigator.userAgent,
      dpr: devicePixelRatio,
      viewport: '1000x500 canvas',
      report,
      pixelsEqual: pixelsEqual && movedExpected === canvas.toDataURL(),
    };
  });
  console.log('ScaleCanvas benchmark', JSON.stringify(results));
  expect(results.pixelsEqual).toBe(true);
  expect(results.report[2]!.optimized.metrics.rendered).toBeLessThanOrEqual(1000);
});

test('large-scene interaction temporarily lowers resolution and restores full quality', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const load = new Function('path', 'return import(path)');
    const { mountCanvas } = await load('/src/engine/canvas.ts');
    const { defaultInk } = await load('/src/engine/scene.ts');
    const canvas = document.createElement('canvas');
    canvas.id = 'adaptive-test';
    canvas.style.cssText =
      'position:fixed;z-index:9999;left:0;top:0;width:600px;height:300px;touch-action:none';
    document.body.append(canvas);
    const engine = mountCanvas(
      canvas,
      () => {},
      () => {},
      () => {},
      (m: { quality: number }) => {
        canvas.dataset.quality = String(m.quality);
      },
    );
    const elements = Array.from({ length: 2000 }, (_, i) => ({
      id: String(i),
      kind: 'rectangle',
      start: { x: 10000 + i * 50, y: 10000 },
      end: { x: 10020 + i * 50, y: 10020 },
    }));
    engine.update(
      { version: 1, elements },
      { pan: { x: 0, y: 0 }, scale: 1 },
      'rectangle',
      false,
      { ink: defaultInk, text: 'Text' },
      false,
    );
  });
  const canvas = page.locator('#adaptive-test');
  await expect(canvas).toHaveAttribute('data-quality', '1');
  await page.mouse.move(100, 100);
  await page.mouse.down();
  await page.mouse.move(150, 150);
  await expect(canvas).toHaveAttribute('data-quality', '0.75');
  await page.mouse.up();
  await expect(canvas).toHaveAttribute('data-quality', '1');
});
