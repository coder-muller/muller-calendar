import { siteName } from "@/lib/site"

import { CONTACT_LINK, SERVICE_HOST, SOURCE_URL } from "./contact"
import type { LegalDocument } from "./types"

/** Bump `version` and `updatedAt` on any change of substance. */
export const termsOfUse: LegalDocument = {
  slug: "terms",
  title: "Termos de Uso",
  description: `As regras para usar o ${siteName}: sua conta, seus espaços, o que é permitido e o que esperar do serviço.`,
  updatedAt: "2026-12-07",
  version: "1.0",
  highlights: [
    `O ${siteName} é gratuito e de código aberto, oferecido como está, sem garantia de disponibilidade.`,
    "Você cuida da sua conta e responde pelo que registra nos espaços.",
    "Quem administra um espaço decide quem entra e o que cada membro pode fazer.",
    "Você pode sair de um espaço ou excluir sua conta quando quiser.",
  ],
  sections: [
    {
      id: "aceitacao",
      title: "Aceitação",
      summary:
        "Ao criar uma conta ou usar o serviço, você concorda com estes termos.",
      blocks: [
        {
          type: "p",
          text: `Estes termos regem o uso do **${siteName}** no endereço **${SERVICE_HOST}**. Ao criar uma conta ou usar o serviço, você concorda com eles e com a [Política de Privacidade](/privacy). Se não concordar, não use o serviço.`,
        },
      ],
    },
    {
      id: "servico",
      title: "O serviço",
      summary: "Uma agenda compartilhada para equipes, gratuita.",
      blocks: [
        {
          type: "p",
          text: `O ${siteName} é uma agenda compartilhada para equipes: espaços, calendários, eventos, permissões por membro, histórico de alterações, importação e exportação. O serviço é gratuito, e seus recursos podem mudar, ser melhorados ou removidos com o tempo.`,
        },
      ],
    },
    {
      id: "conta",
      title: "Sua conta",
      summary: "Dados verdadeiros, uma pessoa por conta e acesso bem guardado.",
      blocks: [
        {
          type: "list",
          items: [
            "Informe dados verdadeiros e mantenha seu e-mail atualizado: é por ele que enviamos códigos e avisos.",
            "Cada conta é de uma pessoa. Não compartilhe sua senha ou [[passkey]].",
            "Você responde pelo que for feito com a sua conta. Se suspeitar de acesso indevido, encerre as sessões em Configurações › Conta, troque a senha e nos avise.",
            "Menores de 18 anos só podem usar o serviço com autorização de um responsável legal, que responde pelo uso.",
          ],
        },
      ],
    },
    {
      id: "espacos",
      title: "Espaços e membros",
      summary:
        "O dono do espaço convida, define permissões e pode remover membros.",
      blocks: [
        {
          type: "p",
          text: "Quem cria um espaço é o dono dele. O dono e os membros com permissão convidam pessoas, definem o acesso de cada uma aos calendários e podem remover membros. A propriedade pode ser transferida para outro membro.",
        },
        {
          type: "p",
          text: "Quem administra um espaço responde pelos dados de terceiros registrados nele, como clientes ou pacientes, e deve ter base legal para tratá-los. Veja [Dados de terceiros nos espaços](/privacy#dados-de-terceiros).",
        },
        {
          type: "p",
          text: "Ao sair de um espaço, ou ser removido, você perde o acesso a ele. Os eventos que você criou em calendários compartilhados continuam com a equipe.",
        },
      ],
    },
    {
      id: "uso-aceitavel",
      title: "Uso aceitável",
      summary: "Use o serviço de boa-fé, sem prejudicar outras pessoas.",
      blocks: [
        { type: "p", text: "Ao usar o serviço, você não pode:" },
        {
          type: "list",
          items: [
            "Registrar conteúdo ilegal ou que viole direitos de outras pessoas.",
            "Enviar convites em massa ou não solicitados.",
            "Acessar contas, espaços ou dados sem autorização.",
            "Contornar limites de tentativas, confirmações ou outras proteções.",
            "Sobrecarregar o serviço, com coleta automatizada ou ataques, ou enviar código malicioso.",
          ],
        },
        {
          type: "p",
          text: `Encontrou uma falha de segurança? Conte para nós em ${CONTACT_LINK} antes de divulgá-la, para que possamos corrigi-la.`,
        },
      ],
    },
    {
      id: "conteudo",
      title: "Seu conteúdo",
      summary:
        "O que você registra continua seu. Usamos só para fazer o serviço funcionar.",
      blocks: [
        {
          type: "p",
          text: "Você mantém os direitos sobre o que registra no serviço: eventos, descrições, fotos e logos. Você nos dá apenas a permissão necessária para guardar, processar e exibir esse conteúdo a você e aos membros do seu espaço, enquanto ele existir no serviço.",
        },
        {
          type: "p",
          text: "Você declara ter o direito de registrar esse conteúdo e responde por ele.",
        },
      ],
    },
    {
      id: "codigo-aberto",
      title: "Código aberto e marca",
      summary:
        "O código é MIT. O nome e o logo não são, e estes termos valem só aqui.",
      blocks: [
        {
          type: "p",
          text: `O código-fonte do ${siteName} é aberto e está disponível [no GitHub](${SOURCE_URL}) sob a [[Licença MIT|licenca-mit]]. A licença cobre o código. Estes termos cobrem o serviço hospedado em ${SERVICE_HOST}.`,
        },
        {
          type: "p",
          text: `Quem instala o código em outro endereço opera o próprio serviço, sob as próprias regras. O nome ${siteName} e o logo não podem ser usados de forma que sugira que essas instalações são oficiais.`,
        },
      ],
    },
    {
      id: "disponibilidade",
      title: "Gratuidade e disponibilidade",
      summary:
        "Gratuito e sem garantia de funcionamento contínuo. Avisamos antes de encerrar.",
      blocks: [
        {
          type: "p",
          text: "O serviço é oferecido gratuitamente, no estado em que se encontra. Ele pode ficar indisponível por manutenção, falhas ou mudanças, e não garantimos que funcione sem interrupções ou erros.",
        },
        {
          type: "p",
          text: "Se o serviço for encerrado, avisaremos por e-mail com pelo menos 30 dias de antecedência, para que você possa exportar seus eventos. Recomendamos exportar periodicamente o que for importante.",
        },
      ],
    },
    {
      id: "responsabilidade",
      title: "Responsabilidade",
      summary:
        "Não respondemos por danos indiretos, nos limites que a lei permite.",
      blocks: [
        {
          type: "p",
          text: "Na medida permitida pela lei, não respondemos por danos indiretos ou lucros cessantes causados por indisponibilidade do serviço, por conteúdo registrado por usuários, por ações de membros de um espaço ou por falhas de fornecedores.",
        },
        {
          type: "p",
          text: "Nada nestes termos afasta direitos que a lei garante a você e que não podem ser renunciados, como os previstos no Código de Defesa do Consumidor.",
        },
      ],
    },
    {
      id: "encerramento",
      title: "Suspensão e encerramento",
      summary:
        "Você pode sair quando quiser. Contas que violem estes termos podem ser suspensas.",
      blocks: [
        {
          type: "p",
          text: "Você pode excluir sua conta a qualquer momento em Configurações › Conta. Veja o que acontece com seus dados na [Política de Privacidade](/privacy#exclusao).",
        },
        {
          type: "p",
          text: `Podemos suspender, por tempo determinado ou não, ou encerrar contas que violem estes termos, coloquem outras pessoas ou o serviço em risco, ou quando a lei exigir. Sempre que possível, informaremos o motivo, e você pode contestar a decisão por ${CONTACT_LINK}.`,
        },
      ],
    },
    {
      id: "alteracoes",
      title: "Alterações nestes termos",
      summary:
        "Avisamos mudanças importantes antes de valerem. Se não concordar, você pode sair.",
      blocks: [
        {
          type: "p",
          text: "Quando estes termos mudarem, atualizamos a data e a versão no topo da página. Mudanças relevantes são avisadas por e-mail ou no app antes de entrarem em vigor. Se você não concordar, pode excluir sua conta. Continuar usando o serviço depois disso significa aceitar a nova versão.",
        },
      ],
    },
    {
      id: "lei-e-foro",
      title: "Lei aplicável e foro",
      summary: "Valem as leis do Brasil, no foro do seu domicílio.",
      blocks: [
        {
          type: "p",
          text: "Estes termos seguem as leis da República Federativa do Brasil. Eventuais disputas serão resolvidas no foro do domicílio do usuário.",
        },
      ],
    },
    {
      id: "contato",
      title: "Contato",
      summary: "Dúvidas sobre estes termos? Escreva para nós.",
      blocks: [
        {
          type: "p",
          text: `Dúvidas, pedidos ou reclamações sobre estes termos: ${CONTACT_LINK}.`,
        },
      ],
    },
  ],
}
