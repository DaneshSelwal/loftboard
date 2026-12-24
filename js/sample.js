/* A small board that shows what Loftboard can do. */
(function () {
  'use strict';
  const LB = window.LB;
  LB.sample = () => {
    const mk = (type, x, y, w, h, text, more) => ({ id: LB.uid(), type, x, y, w, h, text, seed: LB.newSeed(), stroke: 'ink', strokeWidth: 2, font: 'hand', fontSize: 20, align: 'center', sketch: 1, corner: 'round', ...more });
    const ln = (x, y, points, text, more) => ({ id: LB.uid(), type: 'line', x, y, points, text: text || '', seed: LB.newSeed(), stroke: 'ink', strokeWidth: 2, endHead: 'arrow', font: 'hand', fontSize: 16, sketch: 1, ...more });
    return {
      app: 'loftboard', name: 'Sample: how an order is handled', items: [
        mk('text', 40, -130, 400, 50, 'How an order is handled', { fontSize: 36, align: 'left', bold: true }),
        mk('text', 40, -76, 460, 26, 'Double-click any shape to change its words.', { fontSize: 18, align: 'left', stroke: 'grey' }),
        mk('rect', 40, 0, 170, 80, 'Order arrives', { stroke: 'blue', fill: 'blue' }),
        mk('diamond', 300, -20, 180, 120, 'In stock?', { stroke: 'gold', fill: 'gold' }),
        mk('rect', 580, 0, 170, 80, 'Pack and send', { stroke: 'green', fill: 'green' }),
        mk('rect', 305, 200, 170, 80, 'Order more', { stroke: 'red', fill: 'red', fillStyle: 'hatch' }),
        mk('ellipse', 860, -5, 160, 90, 'Customer is happy', { stroke: 'violet', fill: 'violet' }),
        ln(214, 40, [[0, 0], [82, 0]]), ln(484, 40, [[0, 0], [92, 0]], 'yes'), ln(754, 40, [[0, 0], [102, 0]]), ln(390, 104, [[0, 0], [0, 92]], 'no'),
        ln(480, 240, [[0, 0], [185, 0], [185, -156]], '', { strokeStyle: 'dashed', stroke: 'grey', route: 'curve' }),
      ],
    };
  };
})();
