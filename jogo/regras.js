// Regras do jogo: funções puras, sem 3D nem DOM.

export const LIMIAR_SCAN = (70 * Math.PI) / 180;
export const LIMIAR_REARME = (30 * Math.PI) / 180;
export const JANELA_SCAN = 4;
export const MIN_SCANS = 2;
export const CHAVE_RECORDES = 'bussola-jogo-recordes';

export function posicaoEm(pontos, t) {
  if (t <= pontos[0][0]) return [pontos[0][1], pontos[0][2]];
  for (let i = 1; i < pontos.length; i++) {
    const [t1, x1, z1] = pontos[i];
    if (t <= t1) {
      const [t0, x0, z0] = pontos[i - 1];
      const f = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f];
    }
  }
  const u = pontos[pontos.length - 1];
  return [u[1], u[2]];
}

export function trajetoriasDaVariante(cenario, varianteId) {
  const alteracoes = cenario.variantes[varianteId].alteracoes || {};
  const out = {};
  for (const [id, j] of Object.entries(cenario.jogadores)) out[id] = alteracoes[id] || j.pontos;
  return out;
}

export function sortearVariante(cenario, rng = Math.random) {
  const ids = Object.keys(cenario.variantes);
  return ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))];
}

export function criarContadorScans() {
  const tempos = [];
  let armado = true;
  return {
    registar(t, yawRel) {
      const a = Math.abs(yawRel);
      if (armado && a > LIMIAR_SCAN) {
        tempos.push(t);
        armado = false;
      } else if (!armado && a < LIMIAR_REARME) {
        armado = true;
      }
    },
    total: () => tempos.length,
    entre: (t0, t1) => tempos.filter((t) => t >= t0 && t <= t1).length,
  };
}

export function calcularEstrelas({ scansJanela, atencaoCerta, decisaoCerta }) {
  const scan = scansJanela >= MIN_SCANS;
  const atencao = !!atencaoCerta;
  const decisao = !!decisaoCerta;
  return { scan, atencao, decisao, total: Number(scan) + Number(atencao) + Number(decisao) };
}

export function criarArmazem(storage) {
  let dados = {};
  try {
    const bruto = storage ? storage.getItem(CHAVE_RECORDES) : null;
    const lido = bruto ? JSON.parse(bruto) : null;
    if (lido && typeof lido === 'object') dados = lido;
  } catch {
    dados = {};
  }
  const melhor = (id) => (typeof dados[id] === 'number' ? dados[id] : 0);
  return {
    melhor,
    guardar(id, estrelas) {
      if (estrelas <= melhor(id)) return false;
      dados[id] = estrelas;
      try {
        if (storage) storage.setItem(CHAVE_RECORDES, JSON.stringify(dados));
      } catch {
        // Sem armazenamento: o recorde fica só nesta sessão.
      }
      return true;
    },
    apagarTudo() {
      dados = {};
      try {
        if (storage) storage.removeItem(CHAVE_RECORDES);
      } catch {
        // Sem armazenamento: só se apaga o que está em memória.
      }
    },
  };
}

export function estaDesbloqueado(cenario, armazem) {
  const d = cenario.desbloqueio;
  return !d || armazem.melhor(d.cenario) >= d.estrelas;
}

export function yawParaPonto(de, para) {
  return Math.atan2(de[1] - para[1], para[0] - de[0]);
}

// Câmara na consequência: olha para onde a bola vai estar daqui a meio segundo; se isso for
// em cima do Arthur, para o ponto onde a bola acaba; se também for, mantém (null).
export const ANTECIPACAO_CAMARA = 0.5;
export const DIST_ALVO_CAMARA = 1.5;
export const DIST_ALVO_FINAL = 1.2;

export function alvoCamara(bola, tc, arthur) {
  const futuro = posicaoEm(bola, tc + ANTECIPACAO_CAMARA);
  if (Math.hypot(futuro[0] - arthur[0], futuro[1] - arthur[1]) > DIST_ALVO_CAMARA) return futuro;
  const u = bola[bola.length - 1];
  const fim = [u[1], u[2]];
  if (Math.hypot(fim[0] - arthur[0], fim[1] - arthur[1]) > DIST_ALVO_FINAL) return fim;
  return null;
}

// Inclinação da cabeça para ver a bola no chão a esta distância (negativo = para baixo).
// Com a bola colada aos pés ela nunca cabe no ecrã: aí olha em frente, para o lance.
export const DIST_BOLA_NOS_PES = 0.6;
export const PITCH_BOLA_NOS_PES = -0.2;

export function pitchParaBola(dist, alturaOlhos, raioBola) {
  if (dist < DIST_BOLA_NOS_PES) return PITCH_BOLA_NOS_PES;
  const p = -Math.atan2(alturaOlhos - raioBola, Math.max(dist, 0.5));
  return Math.max(-0.6, Math.min(0, p));
}

// Altura da bola: o 4.º valor de um ponto [t, x, z, h] é a altura máxima do arco do troço que chega a esse ponto.
export function alturaEm(pontos, t) {
  for (let i = 1; i < pontos.length; i++) {
    const t0 = pontos[i - 1][0];
    const [t1, , , h = 0] = pontos[i];
    if (t >= t0 && t <= t1) {
      if (!h || t1 === t0) return 0;
      const f = (t - t0) / (t1 - t0);
      return 4 * h * f * (1 - f);
    }
  }
  return 0;
}

export const CHAVE_SOM = 'bussola-jogo-som';
export const CHAVE_GIROSCOPIO = 'bussola-jogo-giroscopio';

export function criarPreferencias(storage) {
  return {
    lerBool(chave, defeito) {
      try {
        const v = storage ? storage.getItem(chave) : null;
        if (v === '1') return true;
        if (v === '0') return false;
        return defeito;
      } catch {
        return defeito;
      }
    },
    guardarBool(chave, valor) {
      try {
        if (storage) storage.setItem(chave, valor ? '1' : '0');
      } catch {
        // Sem armazenamento: a escolha vale só nesta sessão.
      }
    },
  };
}

// Espera pela promessa no máximo `ms`; se falhar ou demorar, resolve com null.
export function comLimite(promessa, ms) {
  return new Promise((resolver) => {
    const temporizador = setTimeout(() => resolver(null), ms);
    Promise.resolve(promessa).then(
      (v) => { clearTimeout(temporizador); resolver(v); },
      () => { clearTimeout(temporizador); resolver(null); },
    );
  });
}
