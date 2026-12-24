/* A small board that shows what Loftboard can do. */
(function () {
  'use strict';
  const LB = window.LB;
  LB.sample = () => {
    const mk = (type, x, y, w, h, text, more) => ({ id: LB.uid(), type, x, y, w, h, text, seed: LB.newSeed(), stroke: 'ink', strokeWidth: 2, font: 'hand', fontSize: 20, align: 'center', sketch: 1, corner: 'round', ...more });
    const ln = (x, y, points, text, more) => ({ id: LB.uid(), type: 'line', x, y, points, text: text || '', seed: LB.newSeed(), stroke: 'ink', strokeWidth: 2, endHead: 'arrow', font: 'hand', fontSize: 16, sketch: 1, ...more });
    const box = {
      a: mk('pill', 40, 5, 170, 70, 'Order arrives', { stroke: 'blue', fill: 'blue' }), b: mk('diamond', 300, -25, 190, 130, 'In stock?', { stroke: 'gold', fill: 'gold' }),
      c: mk('process', 590, 0, 180, 80, 'Pack and send', { stroke: 'green', fill: 'green' }), d: mk('rect', 310, 210, 170, 80, 'Order more', { stroke: 'red', fill: 'red', fillStyle: 'hatch' }),
      e: mk('cloud', 870, -25, 190, 130, 'Happy customer', { stroke: 'violet', fill: 'violet' }), f: mk('database', 40, 190, 130, 120, 'Stock list', { stroke: 'teal', fill: 'teal' }),
    };
    const join = (p, q, text, more) => ln(box[p].x, box[p].y, [[0, 0], [10, 10]], text, { from: { id: box[p].id }, to: { id: box[q].id }, ...more });
    return {
      app: 'loftboard', name: 'Sample: how an order is handled', items: [
        mk('text', 40, -150, 400, 50, 'How an order is handled', { fontSize: 36, align: 'left', bold: true }),
        mk('text', 40, -96, 460, 26, 'Move any shape: the arrows follow. Double-click a shape to change its words.', { fontSize: 18, align: 'left', stroke: 'grey' }),
        ...Object.values(box),
        join('a', 'b'), join('b', 'c', 'yes'), join('c', 'e'), join('b', 'd', 'no'),
        join('d', 'c', 'restock', { to: { id: box.c.id, ax: 0.5, ay: 1 }, strokeStyle: 'dashed', stroke: 'grey', route: 'elbow' }), join('d', 'f', '', { stroke: 'teal', startHead: 'one', endHead: 'many' }),
      ],
    };
  };
})();
