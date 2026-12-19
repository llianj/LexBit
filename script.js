const amostra = "";
const fontes = {
  lexend: "'Lexend','Verdana',sans-serif",
  atkinson: "'Atkinson Hyperlegible','Verdana',sans-serif",
  opendyslexic: "'OpenDyslexic','Lexend','Verdana',sans-serif",
  verdana: "'Verdana','Geneva',sans-serif"
};
const padrao = { fonte: "lexend", tamanho: 26, letras: 0.05, palavras_esp: 0.14, linhas: 1.9, largura: 65, velocidade: 1, tema: "" };
const chave_config = "helpdislexic_config";
const config = Object.assign({}, padrao);
try {
  const guardado = JSON.parse(localStorage.getItem(chave_config) || "{}");
  Object.assign(config, guardado);
} catch (erro) {}

const estado = { texto: "", palavras: [], inicios: [], indice_ativo: -1, falando: false, pausado: false, fala: null, regua: false };
let vozes = [];
const el = (id) => document.getElementById(id);
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

async function extrair_texto_pdf(arquivo) {
  const dados = new Uint8Array(await arquivo.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: dados }).promise;
  let texto = "";
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    const conteudo = await pagina.getTextContent();
    let y_anterior = null;
    for (const item of conteudo.items) {
      if (!item.str) continue;
      const y = item.transform[5];
      const altura = item.height || Math.abs(item.transform[3]) || 12;
      if (y_anterior !== null && Math.abs(y - y_anterior) > altura * 0.5) {
        if (Math.abs(y - y_anterior) > altura * 1.8) texto += "\n";
        else if (/\p{L}-$/u.test(texto) && /^\p{Ll}/u.test(item.str)) texto = texto.slice(0, -1);
        else if (!/\s$/.test(texto)) texto += " ";
      }
      texto += item.str;
      y_anterior = y;
    }
    texto += "\n";
  }
  return texto.replace(/[ \t]+\n/g, "\n").trim();
}

function salvar_config() {
  try { localStorage.setItem(chave_config, JSON.stringify(config)); } catch (erro) {}
}

function formatar(chave, valor) {
  if (chave === "tamanho") return valor + " px";
  if (chave === "letras" || chave === "palavras_esp") return Number(valor).toFixed(2) + " em";
  if (chave === "linhas") return Number(valor).toFixed(1);
  if (chave === "largura") return valor + " ch";
  if (chave === "velocidade") return Number(valor).toFixed(1) + "x";
  return valor;
}

function aplicar_config() {
  const alvo = el("texto_leitura");
  alvo.style.setProperty("--fonte_leitura", fontes[config.fonte] || fontes.lexend);
  alvo.style.setProperty("--tamanho_leitura", config.tamanho + "px");
  alvo.style.setProperty("--letras", config.letras + "em");
  alvo.style.setProperty("--palavras_esp", config.palavras_esp + "em");
  alvo.style.setProperty("--linhas", config.linhas);
  alvo.style.setProperty("--largura", config.largura + "ch");
  el("regua").style.height = (config.tamanho * config.linhas) + "px";
  el("fonte").value = config.fonte;
  el("velocidade").value = config.velocidade;
  el("saida_velocidade").textContent = formatar("velocidade", config.velocidade);
  calcular_linhas();
}

function aplicar_tema(tema) {
  document.documentElement.setAttribute("data_tema", tema);
  const botao = el("botao_tema");
  const destino = tema === "escuro" ? "claro" : "escuro";
  botao.setAttribute("aria-pressed", tema === "escuro" ? "true" : "false");
  botao.setAttribute("aria-label", "Mudar para tema " + destino);
  botao.title = "Mudar para tema " + destino;
  botao.innerHTML = tema === "escuro"
    ? '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>'
    : '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.985 12.486A9 9 0 1 1 11.514 3.015a7 7 0 0 0 9.471 9.471Z"/></svg>';
}

function tema_inicial() {
  if (config.tema) return config.tema;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro";
}

function nivelar_areas_texto() {
  const entrada = el("entrada_texto");
  entrada.style.marginTop = "";
  if (window.matchMedia("(max-width: 860px)").matches) return;
  const deslocamento = el("area_leitura").getBoundingClientRect().top - entrada.getBoundingClientRect().top;
  entrada.style.marginTop = Math.max(0, deslocamento) + "px";
}

function renderizar(texto) {
  parar();
  estado.texto = texto;
  estado.palavras = [];
  estado.inicios = [];
  const alvo = el("texto_leitura");
  alvo.textContent = "";
  let paragrafo = null;
  let fim_anterior = 0;
  for (const achado of texto.matchAll(/\S+/g)) {
    const entre = texto.slice(fim_anterior, achado.index);
    if (!paragrafo || /\n/.test(entre)) {
      paragrafo = document.createElement("p");
      alvo.appendChild(paragrafo);
    }
    const span = document.createElement("span");
    span.className = "palavra";
    span.textContent = achado[0];
    span.dataset.i = String(estado.palavras.length);
    paragrafo.appendChild(span);
    paragrafo.appendChild(document.createTextNode(" "));
    estado.palavras.push(span);
    estado.inicios.push(achado.index);
    fim_anterior = achado.index + achado[0].length;
  }
  if (!estado.palavras.length) {
    const vazio = document.createElement("p");
    vazio.textContent = "Seu texto aparecerá aqui";
    alvo.appendChild(vazio);
  }
  calcular_linhas();
}

function achar_indice(posicao) {
  let baixo = 0;
  let alto = estado.inicios.length - 1;
  let resposta = 0;
  while (baixo <= alto) {
    const meio = (baixo + alto) >> 1;
    if (estado.inicios[meio] <= posicao) { resposta = meio; baixo = meio + 1; } else { alto = meio - 1; }
  }
  return resposta;
}

let linhas = [];

function calcular_linhas() {
  linhas = [];
  estado.palavras.forEach((palavra) => {
    const centro = palavra.offsetTop + palavra.offsetHeight / 2;
    if (!linhas.length || Math.abs(centro - linhas[linhas.length - 1]) > 4) linhas.push(centro);
  });
}

function linha_mais_proxima(y) {
  let melhor = null;
  let menor = Infinity;
  linhas.forEach((centro) => {
    const distancia = Math.abs(centro - y);
    if (distancia < menor) { menor = distancia; melhor = centro; }
  });
  return melhor;
}

function mostrar_palavra_na_regua(palavra) {
  const selo = el("regua_palavra");
  if (!estado.regua || !palavra) { selo.classList.remove("visivel"); return; }
  selo.textContent = palavra.textContent.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  selo.classList.add("visivel");
  const limite = el("area_leitura").clientWidth - selo.offsetWidth - 8;
  selo.style.left = Math.max(8, Math.min(palavra.offsetLeft, limite)) + "px";
}

function posicionar_regua(centro_y) {
  const regua = el("regua");
  const altura = config.tamanho * config.linhas;
  regua.style.top = Math.max(0, centro_y - altura / 2) + "px";
}

function destacar(indice) {
  const anterior = estado.palavras[estado.indice_ativo];
  if (anterior) anterior.classList.remove("palavra_ativa");
  estado.indice_ativo = indice;
  const atual = estado.palavras[indice];
  if (!atual) return;
  atual.classList.add("palavra_ativa");
  atual.scrollIntoView({ block: "center", behavior: "smooth" });
  if (estado.regua) {
    posicionar_regua(atual.offsetTop + atual.offsetHeight / 2);
    mostrar_palavra_na_regua(atual);
  }
}

function atualizar_botoes() {
  const botao = el("botao_ler");
  if (estado.falando && !estado.pausado) botao.textContent = "Pausar";
  else if (estado.pausado) botao.textContent = "Continuar";
  else botao.textContent = "Ler em voz alta";
}

function finalizar() {
  estado.falando = false;
  estado.pausado = false;
  estado.fala = null;
  const atual = estado.palavras[estado.indice_ativo];
  if (atual) atual.classList.remove("palavra_ativa");
  estado.indice_ativo = -1;
  mostrar_palavra_na_regua(null);
  atualizar_botoes();
}

function parar() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  finalizar();
}

function falar_a_partir(indice) {
  if (!("speechSynthesis" in window) || !estado.palavras.length) return;
  window.speechSynthesis.cancel();
  const inicio = estado.inicios[indice];
  const fala = new SpeechSynthesisUtterance(estado.texto.slice(inicio));
  fala.lang = "pt-BR";
  const escolhida = vozes.find((voz) => voz.name === el("voz").value);
  if (escolhida) { fala.voice = escolhida; fala.lang = escolhida.lang; }
  fala.rate = Number(config.velocidade);
  fala.onboundary = (evento) => {
    if (evento.name && evento.name !== "word") return;
    if (estado.fala !== fala) return;
    destacar(achar_indice(inicio + evento.charIndex));
  };
  fala.onend = () => { if (estado.fala === fala) finalizar(); };
  fala.onerror = () => { if (estado.fala === fala) finalizar(); };
  estado.fala = fala;
  estado.falando = true;
  estado.pausado = false;
  destacar(indice);
  atualizar_botoes();
  window.speechSynthesis.speak(fala);
}

function alternar_leitura() {
  if (!("speechSynthesis" in window)) {
    el("botao_ler").textContent = "Voz indisponível neste navegador";
    return;
  }
  if (estado.pausado) {
    window.speechSynthesis.resume();
    estado.pausado = false;
    atualizar_botoes();
  } else if (estado.falando) {
    window.speechSynthesis.pause();
    estado.pausado = true;
    atualizar_botoes();
  } else {
    falar_a_partir(0);
  }
}

function carregar_vozes() {
  if (!("speechSynthesis" in window)) return;
  const todas = window.speechSynthesis.getVoices();
  const portuguesas = todas.filter((voz) => voz.lang.toLowerCase().startsWith("pt"));
  vozes = portuguesas.length ? portuguesas : todas;
  const seletor = el("voz");
  const atual = seletor.value;
  seletor.textContent = "";
  vozes.forEach((voz) => {
    const opcao = document.createElement("option");
    opcao.value = voz.name;
    opcao.textContent = voz.name + " (" + voz.lang + ")";
    seletor.appendChild(opcao);
  });
  if (atual) seletor.value = atual;
}

function reiniciar_se_falando() {
  if (estado.falando) falar_a_partir(Math.max(estado.indice_ativo, 0));
}

el("entrada_texto").value = amostra;
renderizar(amostra);
aplicar_config();
aplicar_tema(tema_inicial());
carregar_vozes();
if ("speechSynthesis" in window) window.speechSynthesis.onvoiceschanged = carregar_vozes;

let temporizador = null;
el("entrada_texto").addEventListener("input", () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => renderizar(el("entrada_texto").value.trim()), 300);
});

el("botao_limpar").addEventListener("click", () => {
  el("entrada_texto").value = "";
  renderizar("");
  el("entrada_texto").focus();
});

el("botao_anexar").addEventListener("click", () => el("entrada_arquivo").click());

el("botao_info").addEventListener("click", () => el("modal_sobre").showModal());

el("botao_fechar_modal").addEventListener("click", () => el("modal_sobre").close());

el("modal_sobre").addEventListener("click", (evento) => {
  if (evento.target !== el("modal_sobre")) return;
  const caixa = el("modal_sobre").getBoundingClientRect();
  const dentro = evento.clientX >= caixa.left && evento.clientX <= caixa.right && evento.clientY >= caixa.top && evento.clientY <= caixa.bottom;
  if (!dentro) el("modal_sobre").close();
});

function alternar_tela_cheia() {
  const ativa = el("cartao_leitura").classList.toggle("tela_cheia");
  el("botao_tela_cheia").setAttribute("aria-pressed", ativa ? "true" : "false");
  document.body.style.overflow = ativa ? "hidden" : "";
  calcular_linhas();
}

el("botao_tela_cheia").addEventListener("click", alternar_tela_cheia);

document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && el("cartao_leitura").classList.contains("tela_cheia")) alternar_tela_cheia();
});

el("entrada_arquivo").addEventListener("change", async (evento) => {
  const arquivo = evento.target.files[0];
  if (!arquivo) return;
  const eh_pdf = arquivo.type === "application/pdf" || /\.pdf$/i.test(arquivo.name);
  let conteudo = "";
  try {
    conteudo = eh_pdf ? await extrair_texto_pdf(arquivo) : await arquivo.text();
  } catch (erro) {
    conteudo = "";
  }
  if (!conteudo.trim() && eh_pdf) conteudo = "Não encontrei texto neste PDF. Se ele for escaneado, vai precisar do OCR, que ainda não existe.";
  evento.target.value = "";
  el("entrada_texto").value = conteudo;
  renderizar(conteudo.trim());
});

el("fonte").addEventListener("change", (evento) => {
  config.fonte = evento.target.value;
  aplicar_config();
  salvar_config();
});

el("velocidade").addEventListener("input", (evento) => {
  config.velocidade = Number(evento.target.value);
  el("saida_velocidade").textContent = formatar("velocidade", config.velocidade);
  salvar_config();
});
el("velocidade").addEventListener("change", reiniciar_se_falando);
el("voz").addEventListener("change", reiniciar_se_falando);

el("botao_ler").addEventListener("click", alternar_leitura);
el("botao_parar").addEventListener("click", parar);

el("botao_regua").addEventListener("click", () => {
  estado.regua = !estado.regua;
  el("botao_regua").setAttribute("aria-pressed", estado.regua ? "true" : "false");
  el("regua").classList.toggle("ligada", estado.regua);
  if (estado.regua) {
    const atual = estado.palavras[estado.indice_ativo] || estado.palavras[0];
    if (atual) posicionar_regua(atual.offsetTop + atual.offsetHeight / 2);
    if (estado.falando) mostrar_palavra_na_regua(estado.palavras[estado.indice_ativo]);
  } else {
    mostrar_palavra_na_regua(null);
  }
});

el("area_leitura").addEventListener("pointermove", (evento) => {
  if (!estado.regua || estado.falando) return;
  const caixa = el("area_leitura").getBoundingClientRect();
  const centro = linha_mais_proxima(evento.clientY - caixa.top);
  if (centro !== null) posicionar_regua(centro);
});

el("texto_leitura").addEventListener("click", (evento) => {
  const palavra = evento.target.closest(".palavra");
  if (!palavra) return;
  falar_a_partir(Number(palavra.dataset.i));
});

el("botao_tema").addEventListener("click", () => {
  const novo = document.documentElement.getAttribute("data_tema") === "escuro" ? "claro" : "escuro";
  config.tema = novo;
  aplicar_tema(novo);
  salvar_config();
});

window.addEventListener("resize", () => {
  calcular_linhas();
  nivelar_areas_texto();
});
if (document.fonts) {
  document.fonts.ready.then(() => {
    calcular_linhas();
    nivelar_areas_texto();
  });
  document.fonts.addEventListener("loadingdone", () => {
    calcular_linhas();
    nivelar_areas_texto();
  });
}
requestAnimationFrame(nivelar_areas_texto);

window.addEventListener("beforeunload", () => {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
});
