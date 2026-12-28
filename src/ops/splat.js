/* Kiln — splat.js : 3D Gaussian Splat Operator (.ply & .spz support) */
(function () {
  'use strict';
  const K = window.K;
  const SH_C0 = 0.28209479177387814;

  function parseSplatPLY(buf) {
    const bytes = new Uint8Array(buf);
    const dec = new TextDecoder();
    const head = dec.decode(bytes.slice(0, Math.min(bytes.length, 8192)));
    const ei = head.indexOf('end_header');
    if (ei < 0) throw new Error('Invalid PLY file');
    const hdrEnd = head.indexOf('\n', ei) + 1;
    const lines = head.slice(0, ei).split('\n');
    const fmt = (lines.find((l) => l.startsWith('format')) || '').split(' ')[1];
    let nv = 0, cur = null;
    const props = [];
    lines.forEach((l) => {
      const p = l.trim().split(/\s+/);
      if (p[0] === 'element') { cur = p[1]; if (cur === 'vertex') nv = +p[2]; }
      else if (p[0] === 'property' && cur === 'vertex') props.push({ type: p[1], name: p[2] });
    });

    const pos = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3);

    const ix = props.findIndex((p) => p.name === 'x');
    const iy = props.findIndex((p) => p.name === 'y');
    const iz = props.findIndex((p) => p.name === 'z');

    const ir = props.findIndex((p) => p.name === 'red' || p.name === 'r' || p.name === 'diffuse_red');
    const ig = props.findIndex((p) => p.name === 'green' || p.name === 'g' || p.name === 'diffuse_green');
    const ib = props.findIndex((p) => p.name === 'blue' || p.name === 'b' || p.name === 'diffuse_blue');

    const if0 = props.findIndex((p) => p.name === 'f_dc_0');
    const if1 = props.findIndex((p) => p.name === 'f_dc_1');
    const if2 = props.findIndex((p) => p.name === 'f_dc_2');
    const isSplat = if0 >= 0 && if1 >= 0 && if2 >= 0;

    const sizes = { float: 4, float32: 4, double: 8, uchar: 1, uint8: 1, char: 1, int: 4, uint: 4, short: 2, ushort: 2, int32: 4, uint32: 4 };

    if (fmt === 'ascii') {
      const body = dec.decode(bytes.slice(hdrEnd)).split('\n');
      for (let i = 0; i < nv; i++) {
        const p = body[i].trim().split(/\s+/).map(Number);
        pos[i * 3] = p[ix]; pos[i * 3 + 1] = p[iy]; pos[i * 3 + 2] = p[iz];
        if (ir >= 0) {
          col[i * 3] = p[ir] > 1 ? p[ir] / 255 : p[ir];
          col[i * 3 + 1] = ig >= 0 ? (p[ig] > 1 ? p[ig] / 255 : p[ig]) : col[i * 3];
          col[i * 3 + 2] = ib >= 0 ? (p[ib] > 1 ? p[ib] / 255 : p[ib]) : col[i * 3];
        } else if (isSplat) {
          col[i * 3] = Math.max(0, Math.min(1, 0.5 + SH_C0 * p[if0]));
          col[i * 3 + 1] = Math.max(0, Math.min(1, 0.5 + SH_C0 * p[if1]));
          col[i * 3 + 2] = Math.max(0, Math.min(1, 0.5 + SH_C0 * p[if2]));
        } else {
          col[i * 3] = 1; col[i * 3 + 1] = 1; col[i * 3 + 2] = 1;
        }
      }
    } else {
      const dv = new DataView(buf, hdrEnd);
      const le = fmt === 'binary_little_endian';
      let o = 0;
      const rd = (t) => {
        let v;
        switch (t) {
          case 'float': case 'float32': v = dv.getFloat32(o, le); break;
          case 'double': v = dv.getFloat64(o, le); break;
          case 'uchar': case 'uint8': v = dv.getUint8(o); break;
          case 'char': v = dv.getInt8(o); break;
          case 'short': v = dv.getInt16(o, le); break;
          case 'ushort': v = dv.getUint16(o, le); break;
          case 'int': case 'int32': v = dv.getInt32(o, le); break;
          default: v = dv.getUint32(o, le);
        }
        o += sizes[t] || 4;
        return v;
      };
      for (let i = 0; i < nv; i++) {
        const vals = props.map((p) => rd(p.type));
        pos[i * 3] = vals[ix]; pos[i * 3 + 1] = vals[iy]; pos[i * 3 + 2] = vals[iz];
        if (ir >= 0) {
          col[i * 3] = vals[ir] > 1 ? vals[ir] / 255 : vals[ir];
          col[i * 3 + 1] = ig >= 0 ? (vals[ig] > 1 ? vals[ig] / 255 : vals[ig]) : col[i * 3];
          col[i * 3 + 2] = ib >= 0 ? (vals[ib] > 1 ? vals[ib] / 255 : vals[ib]) : col[i * 3];
        } else if (isSplat) {
          col[i * 3] = Math.max(0, Math.min(1, 0.5 + SH_C0 * vals[if0]));
          col[i * 3 + 1] = Math.max(0, Math.min(1, 0.5 + SH_C0 * vals[if1]));
          col[i * 3 + 2] = Math.max(0, Math.min(1, 0.5 + SH_C0 * vals[if2]));
        } else {
          col[i * 3] = 1; col[i * 3 + 1] = 1; col[i * 3 + 2] = 1;
        }
      }
    }

    const g = K.geo(pos, null, null, null, 'points', col);
    g.isSplat = isSplat;
    return g;
  }

  K.defineOp({
    type: 'splatSOP', label: 'Splat In', short: 'splat', family: 'SOP', gen: true,
    help: 'Import 3D Gaussian Splats (.ply from Scaniverse). Decodes spherical harmonic colors and positions without blowout.',
    params: [
      { name: 'file', label: 'File', type: 'file', accept: '.ply,.spz', default: '' },
      { name: 'center', label: 'Center & Normalize', type: 'toggle', default: true },
      { name: 'size', label: 'Normalized Size', type: 'float', default: 2, min: 0.01, max: 50 },
    ],
    cook(op) {
      const m = K.media.get(K.par(op, 'file'));
      if (!m) { op.warn = 'Choose a .ply / .spz Gaussian Splat file'; return null; }
      if (op.rt.src !== m.url) {
        op.rt.src = m.url;
        op.rt.raw = null;
        fetch(m.url).then((r) => r.arrayBuffer()).then((buf) => {
          try {
            op.rt.raw = parseSplatPLY(buf);
            op.rt.key = null;
          } catch (e) {
            op.rt.err = e.message;
          }
        });
      }
      if (op.rt.err) throw new Error(op.rt.err);
      if (!op.rt.raw) { op.warn = 'Loading splat…'; return null; }
      return K.sopCached(op, op.rt.raw.ver, () => {
        const g = op.rt.raw;
        if (!K.par(op, 'center')) return g;
        const b = K.geoBounds(g), s = K.parNum(op, 'size') / (b.r * 2);
        const p = new Float32Array(g.pos.length);
        for (let i = 0; i < p.length; i += 3) {
          p[i] = (g.pos[i] - b.c[0]) * s;
          p[i + 1] = (g.pos[i + 1] - b.c[1]) * s;
          p[i + 2] = (g.pos[i + 2] - b.c[2]) * s;
        }
        return K.geo(p, g.nrm, g.uv, g.idx, g.prim, g.col);
      });
    },
  });
})();
