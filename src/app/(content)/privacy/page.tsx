import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacidade — Progresso Coach",
  description: "Política de Privacidade da plataforma Progresso Coach.",
};

const sections: { title: string; paragraphs: string[]; items?: string[] }[] = [
  {
    title: "1. Quem é responsável pelos seus dados",
    paragraphs: [
      "O Progresso Coach é uma plataforma que coaches, personal trainers e clínicas usam para acompanhar os seus alunos.",
      "Se você é aluno, o controlador dos seus dados é o coach ou a clínica que convidou você. O coach ou a clínica decide quais dados coletar e para que usar esses dados. O Progresso Coach é o operador: guarda e processa os dados em nome do coach ou da clínica, conforme as instruções dele.",
      "Se você é coach ou dono de uma clínica, o Progresso Coach é o controlador dos dados da sua conta (nome, e-mail, plano e pagamento).",
    ],
  },
  {
    title: "2. Dados que coletamos",
    paragraphs: ["Coletamos somente os dados necessários para o acompanhamento:"],
    items: [
      "Dados pessoais: nome, e-mail, telefone (WhatsApp), sexo, data de nascimento e objetivo.",
      "Dados de saúde: respostas da anamnese (histórico, lesões, medicamentos e hábitos), peso, medidas, dobras cutâneas, percentual de gordura e relatos dos check-ins.",
      "Fotos de evolução: as fotos de frente, de costas e de lado que você envia nos check-ins.",
      "Plano de acompanhamento: dietas, treinos e retornos do coach.",
      "Mensagens de WhatsApp trocadas com o coach pela plataforma.",
      "Dados técnicos: registros de acesso e de erros, necessários para operar e proteger o serviço.",
    ],
  },
  {
    title: "3. Dados de saúde e fotos",
    paragraphs: [
      "Os dados de saúde e as fotos são dados pessoais sensíveis pela LGPD (art. 11). O coach ou a clínica usa esses dados somente para o seu acompanhamento físico e nutricional.",
      "As fotos precisam de uma autorização separada e explícita. O portal pede essa autorização antes do primeiro envio de fotos. A aceitação destes termos não inclui a autorização das fotos.",
      "A autorização das fotos é opcional. Sem ela, você envia os check-ins sem fotos. Você pode revogar a autorização a qualquer momento, no menu Privacidade do portal.",
    ],
  },
  {
    title: "4. Quem pode ver os seus dados",
    paragraphs: [],
    items: [
      "Os coaches da clínica que acompanha você podem ver os seus dados, as suas fotos incluídas. Uma clínica com vários coaches compartilha os alunos entre os coaches dela.",
      "Coaches de outras clínicas nunca veem os seus dados. Cada clínica é separada das outras.",
      "A equipe do Progresso Coach só acessa os dados quando é necessário para operar o serviço, dar suporte ou cumprir a lei.",
      "Ninguém vende os seus dados. Não usamos os seus dados para publicidade.",
    ],
  },
  {
    title: "5. Onde os dados ficam",
    paragraphs: [
      "Os dados ficam em um banco de dados PostgreSQL gerenciado, com criptografia nas conexões.",
      "As fotos ficam em um armazenamento privado (Cloudflare R2). As fotos não têm link público. O sistema só entrega uma foto depois de verificar a sessão e a clínica de quem pede a foto.",
    ],
  },
  {
    title: "6. Prestadores de serviço (suboperadores)",
    paragraphs: [
      "Usamos estes prestadores para operar o serviço. Cada um recebe somente o mínimo necessário:",
    ],
    items: [
      "Provedor de nuvem e banco de dados: hospedagem da aplicação e dos dados.",
      "Cloudflare (R2): armazenamento das fotos e das imagens.",
      "Resend: envio de e-mails (convites e códigos de verificação).",
      "Meta (WhatsApp Cloud API): envio das mensagens de WhatsApp do coach.",
      "OpenRouter: modelos de IA que ajudam o coach a gerar dietas, treinos e avaliações. Quando o coach pede uma avaliação com IA, as fotos do check-in vão para o modelo em resolução reduzida.",
      "Sentry: registro de erros, com os textos e as imagens da tela mascarados.",
      "Google Analytics: estatísticas de uso, somente com o seu consentimento no aviso de cookies.",
    ],
  },
  {
    title: "7. WhatsApp",
    paragraphs: [
      "As mensagens automáticas de WhatsApp não contêm dados de saúde nem fotos. Essas mensagens têm somente um aviso curto e um link para o portal. Você vê os detalhes somente depois de entrar no portal.",
    ],
  },
  {
    title: "8. Base legal",
    paragraphs: [
      "O tratamento dos dados pessoais tem como base a execução do contrato de acompanhamento com o coach ou a clínica (LGPD, art. 7, V). O tratamento dos dados de saúde tem como base a tutela da saúde e o seu consentimento (LGPD, art. 11). O tratamento das fotos tem como base o seu consentimento específico (LGPD, art. 11, I).",
    ],
  },
  {
    title: "9. Exclusão dos dados",
    paragraphs: [
      "Você pode pedir a exclusão dos seus dados no menu Privacidade do portal. O coach recebe o pedido na plataforma.",
      "O coach pode excluir um aluno por completo, em qualquer plano. A exclusão remove o cadastro, a anamnese, os check-ins, as fotos, as dietas, os treinos, as mensagens e o acesso ao portal. Depois da exclusão, não é possível recuperar os dados.",
      "Quando uma clínica é excluída, todos os dados dela e dos alunos dela são excluídos, fotos incluídas.",
    ],
  },
  {
    title: "10. Seus direitos",
    paragraphs: [
      "Você pode pedir acesso, correção, portabilidade ou exclusão dos seus dados, e revogar um consentimento (LGPD, art. 18). Se você é aluno, faça o pedido ao seu coach ou à sua clínica. Se o coach não responder, fale conosco pela página de Contato.",
    ],
  },
  {
    title: "11. Retenção",
    paragraphs: [
      "Os dados ficam guardados enquanto o acompanhamento estiver ativo, ou até um pedido de exclusão. Depois disso, os dados são excluídos. As cópias de segurança expiram conforme o prazo do provedor do banco de dados.",
    ],
  },
  {
    title: "12. Segurança",
    paragraphs: [
      "Usamos criptografia das senhas e das conexões, separação dos dados por clínica e controle de acesso por perfil. Nenhum sistema é 100% seguro. Se acontecer um incidente de segurança, vamos informar o coach ou a clínica e a ANPD, conforme a LGPD.",
    ],
  },
  {
    title: "13. Contato",
    paragraphs: [
      "Para dúvidas sobre privacidade, fale conosco pela página de Contato.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <h1 className="font-heading text-headline font-bold tracking-[-0.02em] text-foreground">
        Privacidade
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Última atualização: 1 de dezembro de 2026
      </p>

      <div className="mt-10 space-y-8">
        {sections.map((section) => (
          <section key={section.title} className="space-y-2">
            <h2 className="font-heading text-lg font-bold text-foreground">
              {section.title}
            </h2>
            {section.paragraphs.map((text) => (
              <p key={text} className="text-sm leading-[1.7] text-muted-foreground">
                {text}
              </p>
            ))}
            {section.items ? (
              <ul className="list-disc space-y-1 pl-5 text-sm leading-[1.7] text-muted-foreground">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>

      <p className="mt-10 text-sm text-muted-foreground">
        Clínicas e coaches: veja o nosso{" "}
        <Link href="/dpa" className="text-primary underline">
          Acordo de Tratamento de Dados (DPA)
        </Link>
        .
      </p>
    </>
  );
}
