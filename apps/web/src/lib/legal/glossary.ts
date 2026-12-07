/**
 * Plain-language definitions for the legal and technical words in the
 * documents. Inline markup `[[label]]` (key = label in lowercase) or
 * `[[label|key]]` (when the label is inflected) marks a term; mark only its
 * first use in each document.
 */
export const LEGAL_GLOSSARY = {
  lgpd: {
    term: "LGPD",
    definition:
      "Lei Geral de Proteção de Dados (Lei nº 13.709/2018), a lei brasileira que define como dados pessoais podem ser usados e quais direitos você tem sobre eles.",
  },
  anpd: {
    term: "ANPD",
    definition:
      "Autoridade Nacional de Proteção de Dados, o órgão público que fiscaliza o cumprimento da LGPD e recebe reclamações.",
  },
  controlador: {
    term: "Controlador",
    definition:
      "Quem decide por que e como os dados pessoais são usados, e responde por isso.",
  },
  operador: {
    term: "Operador",
    definition:
      "Quem trata dados pessoais em nome do controlador, seguindo as instruções dele.",
  },
  encarregado: {
    term: "Encarregado",
    definition:
      "A pessoa indicada para falar com os titulares e com a ANPD sobre proteção de dados, também chamada de DPO.",
  },
  titular: {
    term: "Titular",
    definition: "A pessoa a quem os dados pessoais se referem. Aqui, você.",
  },
  "base-legal": {
    term: "Base legal",
    definition:
      "O motivo, previsto na LGPD, que autoriza um uso de dados. Sem uma base legal, o uso não é permitido.",
  },
  "execucao-de-contrato": {
    term: "Execução de contrato",
    definition:
      "Base legal para usar os dados necessários para entregar o serviço que você pediu ao criar a conta.",
  },
  "legitimo-interesse": {
    term: "Legítimo interesse",
    definition:
      "Base legal para usos que você pode razoavelmente esperar, como proteger sua conta, desde que não passem por cima dos seus direitos. Você pode se opor a eles.",
  },
  hash: {
    term: "Hash",
    definition:
      "Uma transformação de mão única: guardamos uma impressão digital da senha, não a senha. Nem nós conseguimos lê-la de volta.",
  },
  passkey: {
    term: "Passkey",
    definition:
      "Uma forma de entrar sem senha, usando o desbloqueio do seu aparelho, como digital, rosto ou PIN. O segredo nunca sai do aparelho.",
  },
  cookie: {
    term: "Cookie",
    definition:
      "Um pequeno arquivo que o site guarda no seu navegador. Aqui, só para manter você conectado e lembrar preferências.",
  },
  "transferencia-internacional": {
    term: "Transferência internacional",
    definition:
      "Quando dados pessoais são enviados ou guardados em outro país, por exemplo, em servidores de um fornecedor nos Estados Unidos.",
  },
  anonimizacao: {
    term: "Anonimização",
    definition:
      "Remover dos dados tudo o que permite identificar uma pessoa, de forma que não seja mais possível saber a quem se referem.",
  },
  portabilidade: {
    term: "Portabilidade",
    definition:
      "O direito de receber seus dados em formato que permita levá-los para outro serviço.",
  },
  "licenca-mit": {
    term: "Licença MIT",
    definition:
      "Uma licença de código aberto que permite usar, copiar e modificar o código livremente, desde que o aviso de direitos autorais seja mantido.",
  },
} as const satisfies Record<string, { term: string; definition: string }>

export type GlossaryKey = keyof typeof LEGAL_GLOSSARY

export function isGlossaryKey(key: string): key is GlossaryKey {
  return Object.hasOwn(LEGAL_GLOSSARY, key)
}
