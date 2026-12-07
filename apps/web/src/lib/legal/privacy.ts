import { siteName } from "@/lib/site"

import { CONTACT_LINK, SERVICE_HOST } from "./contact"
import type { LegalDocument } from "./types"

/**
 * Written against what the code actually does (Dec 2026): keep it in step
 * when data handling changes, and bump `version` and `updatedAt`.
 */
export const privacyPolicy: LegalDocument = {
  slug: "privacy",
  title: "Política de Privacidade",
  description: `Quais dados pessoais o ${siteName} trata, por quê, por quanto tempo e como você exerce seus direitos.`,
  updatedAt: "2026-12-07",
  version: "1.0",
  sections: [
    {
      id: "quem-somos",
      title: "Quem somos",
      blocks: [
        {
          type: "p",
          text: `Esta política explica como o **${siteName}**, uma agenda compartilhada para equipes mantida como projeto independente e de código aberto, trata dados pessoais no serviço disponível em **${SERVICE_HOST}**, conforme a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).`,
        },
        {
          type: "p",
          text: `O ${siteName} é o **controlador** dos dados da sua conta e do uso do serviço. Para qualquer assunto de privacidade, incluindo pedidos sobre seus dados, o canal de atendimento é ${CONTACT_LINK}.`,
        },
        {
          type: "p",
          text: "Como agente de tratamento de pequeno porte, o serviço está dispensado de indicar um encarregado (Resolução CD/ANPD nº 2/2022, art. 11), e esse e-mail cumpre o papel de canal de comunicação com os titulares.",
        },
        {
          type: "note",
          text: `Instalações do código feitas por terceiros em outros endereços são operadas por quem as hospeda. Esta política vale apenas para ${SERVICE_HOST}.`,
        },
      ],
    },
    {
      id: "dados",
      title: "Dados que tratamos",
      blocks: [
        {
          type: "table",
          caption: "Categorias de dados pessoais",
          columns: ["Categoria", "O que inclui", "Origem"],
          rows: [
            [
              "Conta",
              "Nome, e-mail, senha (guardada só como hash) e foto de perfil, se você enviar uma.",
              "Você",
            ],
            [
              "Acesso e segurança",
              "Sessões (endereço IP, navegador e sistema), passkeys (chave pública, identificador da credencial, nome do dispositivo e dados técnicos do autenticador), códigos de verificação e registros de tentativas.",
              "Gerados pelo uso",
            ],
            [
              "Espaços e membros",
              "Nome e logo do espaço, membros, permissões e convites (com o e-mail de quem foi convidado).",
              "Você e os membros",
            ],
            [
              "Agenda",
              "Calendários e eventos (título, descrição, links, horários e recorrência) e o histórico de alterações de cada evento.",
              "Você e os membros",
            ],
            [
              "Auditoria do espaço",
              "Registro de ações no espaço, com o nome de quem agiu e, em entradas sobre membros e convites, o e-mail envolvido.",
              "Gerado pelo uso",
            ],
          ],
        },
        {
          type: "p",
          text: "Ao **importar do Google Agenda**, lemos dos arquivos .ics ou .zip apenas título, descrição, horários, recorrência, links e o identificador de cada evento. Local, convidados e lembretes são descartados, e o arquivo enviado não é guardado.",
        },
        {
          type: "p",
          text: "Não pedimos dados pessoais sensíveis. Evite registrá-los em eventos quando não for necessário: tudo o que está em um calendário fica visível para quem tem acesso a ele.",
        },
      ],
    },
    {
      id: "finalidades",
      title: "Para que usamos e com qual base legal",
      blocks: [
        {
          type: "table",
          caption: "Finalidades e bases legais",
          columns: ["Finalidade", "Base legal (LGPD)"],
          rows: [
            [
              "Criar e manter sua conta e permitir seu acesso",
              "Execução de contrato (art. 7º, V)",
            ],
            [
              "Enviar e-mails do serviço: códigos, convites e avisos de segurança",
              "Execução de contrato (art. 7º, V)",
            ],
            [
              "Operar espaços, calendários, eventos e permissões",
              "Execução de contrato (art. 7º, V)",
            ],
            [
              "Proteger contas e o serviço: limitar tentativas, confirmar ações sensíveis, mostrar sessões ativas e bloquear abusos",
              "Legítimo interesse (art. 7º, IX) e exercício regular de direitos (art. 7º, VI)",
            ],
            [
              "Manter o histórico de eventos e a auditoria do espaço, para que a equipe saiba quem mudou o quê",
              "Legítimo interesse (art. 7º, IX)",
            ],
            [
              "Cumprir obrigações legais e atender autoridades",
              "Obrigação legal (art. 7º, II)",
            ],
          ],
        },
        {
          type: "p",
          text: "Não vendemos dados pessoais, não os usamos para publicidade e não tomamos decisões automatizadas sobre você.",
        },
      ],
    },
    {
      id: "dados-de-terceiros",
      title: "Dados de terceiros nos espaços",
      blocks: [
        {
          type: "p",
          text: `Quando um espaço registra em eventos dados de outras pessoas, como clientes ou pacientes, quem administra o espaço é o **controlador** desses dados e decide o que entra na agenda. Nesse caso, o ${siteName} atua como **operador**: guarda e exibe esses dados apenas para prestar o serviço ao espaço.`,
        },
        {
          type: "p",
          text: "Pedidos de titulares sobre esses dados devem ser feitos primeiro ao espaço responsável. Se chegarem até nós, encaminhamos ou ajudamos o espaço a atendê-los.",
        },
      ],
    },
    {
      id: "compartilhamento",
      title: "Com quem compartilhamos",
      blocks: [
        {
          type: "table",
          caption: "Compartilhamento de dados",
          columns: ["Com quem", "Para quê"],
          rows: [
            [
              "Membros do seu espaço",
              "Veem seu nome, sua foto, os eventos e o histórico conforme as permissões de cada um. O e-mail completo aparece para quem gerencia membros e, nas entradas de auditoria sobre membros e convites, para quem pode ver a auditoria.",
            ],
            [
              "Resend",
              "Envio dos e-mails do serviço (destinatário e conteúdo da mensagem).",
            ],
            [
              "Cloudflare (R2)",
              "Armazenamento das fotos de perfil e dos logos dos espaços.",
            ],
            ["Oracle Cloud", "Hospedagem dos servidores e do banco de dados."],
            [
              "DiceBear",
              "Gera o logo padrão de um espaço. Ao exibi-lo, o navegador busca a imagem no DiceBear, que recebe o endereço IP e dados do navegador de quem vê. Nenhum dado da conta é enviado.",
            ],
            [
              "Autoridades",
              "Quando exigido por lei ou por ordem judicial, no limite do que for exigido.",
            ],
            [
              "Administração do serviço",
              "Pode buscar uma conta pelo e-mail completo e, para moderar, suspender a conta, encerrar sessões ou excluí-la. Essas ações exigem confirmação reforçada e ficam registradas.",
            ],
          ],
        },
      ],
    },
    {
      id: "transferencia-internacional",
      title: "Transferência internacional",
      blocks: [
        {
          type: "p",
          text: "Resend e Cloudflare processam dados principalmente nos Estados Unidos (transferência internacional), e outros fornecedores podem usar servidores fora do Brasil. Essas transferências são necessárias para executar o serviço que você usa (LGPD, art. 33, IX, combinado com o art. 7º, V) e se limitam aos dados que cada fornecedor precisa.",
        },
      ],
    },
    {
      id: "retencao",
      title: "Por quanto tempo guardamos",
      blocks: [
        {
          type: "table",
          caption: "Prazos de retenção",
          columns: ["Dado", "Prazo"],
          rows: [
            ["Conta e perfil", "Enquanto a conta existir."],
            [
              "Sessões",
              "Expiram após 7 dias sem uso, ou quando você sai ou as encerra. O registro expirado pode permanecer no banco até ser removido.",
            ],
            ["Códigos de verificação", "10 minutos, ou até serem usados."],
            ["Registros de tentativas e de envio de códigos", "Até 24 horas."],
            [
              "Eventos e histórico",
              "Enquanto existirem no espaço. Um evento excluído (que não seja uma série) pode ser restaurado por 24 horas. Depois desse prazo, o histórico dele é apagado na próxima exclusão feita no mesmo espaço.",
            ],
            [
              "Auditoria do espaço",
              "Enquanto o espaço existir. Ao excluir o espaço, todo o registro é apagado.",
            ],
            [
              "Convites",
              "Válidos por 7 dias. O registro permanece enquanto o espaço existir.",
            ],
            [
              "Fotos e logos",
              "Até serem trocados ou removidos. A versão anterior é apagada em até 1 dia.",
            ],
          ],
        },
        {
          type: "p",
          text: "Podemos guardar dados por mais tempo apenas para cumprir obrigação legal ou para exercer direitos em processos (LGPD, art. 16, I, e art. 7º, VI).",
        },
      ],
    },
    {
      id: "exclusao",
      title: "Exclusão da conta",
      blocks: [
        {
          type: "p",
          text: "Você pode excluir sua conta em **Configurações › Conta › Excluir conta**. Antes, é preciso transferir ou excluir os espaços de que você é dono, e a exclusão é confirmada por um código enviado por e-mail ou por uma passkey.",
        },
        {
          type: "list",
          items: [
            "Apagamos imediatamente sua conta, sessões, passkeys, calendários pessoais e os convites que você enviou. Sua foto é removida logo em seguida.",
            "Eventos que você criou em calendários compartilhados continuam no espaço, sem vínculo com a sua conta, porque pertencem à equipe.",
            "Entradas de auditoria guardam o nome registrado na época, para que o espaço mantenha a prestação de contas, até que o espaço seja excluído.",
          ],
        },
      ],
    },
    {
      id: "cookies",
      title: "Cookies e armazenamento local",
      blocks: [
        {
          type: "table",
          caption: "Cookies usados",
          columns: ["Cookie", "Para quê", "Duração"],
          rows: [
            [
              "__Secure-better-auth.session_token",
              "Mantém você conectado com segurança.",
              "7 dias",
            ],
            [
              "better-auth-passkey",
              "Protege o login com passkey.",
              "5 minutos, durante o login ou o cadastro de uma passkey",
            ],
            [
              "sidebar_state",
              "Lembra se a barra lateral está aberta.",
              "7 dias",
            ],
          ],
        },
        {
          type: "p",
          text: "O navegador também guarda preferências no seu dispositivo, como tema, opções de exportação, grupos recolhidos, o último calendário usado, as cores de eventos de cada espaço, eventos abertos recentemente pela busca e se você dispensou ou adiou o aviso de passkey. Esses itens não saem do dispositivo, e os eventos recentes são apagados quando você sai da conta.",
        },
      ],
    },
    {
      id: "seguranca",
      title: "Segurança",
      blocks: [
        {
          type: "list",
          items: [
            "Senhas guardadas apenas como hash (scrypt) e conexão sempre cifrada (HTTPS com HSTS).",
            "Verificação de e-mail, limite de tentativas de login e de envio de códigos.",
            "Confirmação por código ou passkey antes de ações sensíveis, como excluir a conta ou um espaço.",
            "Políticas de segurança do navegador (CSP) e e-mails mascarados na lista de membros para quem não os gerencia.",
            "Código aberto, que qualquer pessoa pode inspecionar.",
          ],
        },
        {
          type: "p",
          text: "Se houver um incidente de segurança que possa trazer risco ou dano relevante, avisaremos a ANPD e as pessoas afetadas (LGPD, art. 48).",
        },
      ],
    },
    {
      id: "direitos",
      title: "Seus direitos",
      blocks: [
        {
          type: "p",
          text: "Pela LGPD (art. 18), você pode pedir a qualquer momento:",
        },
        {
          type: "list",
          items: [
            "Confirmação de que tratamos seus dados e acesso a eles.",
            "Correção de dados incompletos, inexatos ou desatualizados.",
            "Anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desacordo com a lei.",
            "Portabilidade dos seus dados a outro fornecedor.",
            "Informação sobre com quem compartilhamos seus dados.",
            "Revisão ou oposição a um tratamento feito com base em legítimo interesse.",
          ],
        },
        {
          type: "p",
          text: `Nome, foto, e-mail, senha e passkeys podem ser alterados, e sessões encerradas, em **Configurações › Conta**, onde você também exclui a conta. Para os demais pedidos, escreva para ${CONTACT_LINK}. Respondemos em até 15 dias e podemos pedir uma confirmação de identidade antes.`,
        },
        {
          type: "p",
          text: "Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).",
        },
      ],
    },
    {
      id: "criancas-e-adolescentes",
      title: "Crianças e adolescentes",
      blocks: [
        {
          type: "p",
          text: "O serviço é pensado para o uso profissional por equipes. Menores de 18 anos só devem usá-lo com autorização e acompanhamento de um responsável legal, e dados de crianças (até 12 anos) só são tratados com o consentimento específico de um dos pais ou responsável (LGPD, art. 14).",
        },
        {
          type: "p",
          text: `Se soubermos de uma conta de criança criada sem esse consentimento, ela será excluída. Responsáveis podem pedir a exclusão por ${CONTACT_LINK}.`,
        },
      ],
    },
    {
      id: "alteracoes",
      title: "Alterações nesta política",
      blocks: [
        {
          type: "p",
          text: "Quando esta política mudar, atualizamos a data e a versão no topo da página. Mudanças relevantes, como novos usos ou novos fornecedores, são avisadas por e-mail ou no app antes de entrarem em vigor.",
        },
      ],
    },
  ],
}
