import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Acordo de Tratamento de Dados (DPA) — Progresso Coach",
  description:
    "Acordo de Tratamento de Dados Pessoais entre a clínica e o Progresso Coach.",
};

const clauses: { title: string; paragraphs: string[]; items?: string[] }[] = [
  {
    title: "1. Partes e objeto",
    paragraphs: [
      "Este acordo é parte do contrato do plano Clínica (ou de outro plano) entre a clínica ou o coach (o Controlador) e o Progresso Coach (o Operador).",
      "Este acordo define como o Operador trata os dados pessoais dos alunos em nome do Controlador, conforme a Lei nº 13.709/2018 (LGPD).",
    ],
  },
  {
    title: "2. Papéis",
    paragraphs: [
      "O Controlador decide quais dados coletar, para que usar os dados e por quanto tempo guardar os dados. O Controlador é responsável pela base legal do tratamento e pelo consentimento dos alunos, quando necessário.",
      "O Operador trata os dados somente para prestar o serviço e conforme as instruções do Controlador. As instruções são este acordo, o contrato e as ações do Controlador na plataforma.",
    ],
  },
  {
    title: "3. Dados e titulares",
    paragraphs: ["Titulares: os alunos do Controlador e os coaches da clínica."],
    items: [
      "Dados de cadastro: nome, e-mail, telefone, sexo, data de nascimento e objetivo.",
      "Dados de saúde (sensíveis): anamnese, peso, medidas, composição corporal e relatos.",
      "Fotos de evolução (sensíveis), com o consentimento explícito do aluno, registrado no portal.",
      "Dietas, treinos, retornos, notas do coach e mensagens de WhatsApp.",
    ],
  },
  {
    title: "4. Obrigações do Operador",
    paragraphs: ["O Operador vai:"],
    items: [
      "Tratar os dados somente conforme as instruções do Controlador.",
      "Manter os dados de cada clínica separados dos dados das outras clínicas.",
      "Guardar as fotos em armazenamento privado, sem links públicos, com acesso somente para os coaches da clínica e para o próprio aluno. A equipe do Operador só acessa os dados quando é necessário para operar o serviço, dar suporte ou cumprir a lei.",
      "Não colocar dados de saúde nem fotos nas mensagens automáticas de WhatsApp. Essas mensagens enviam somente um link para o portal.",
      "Garantir que as pessoas com acesso aos dados têm um dever de confidencialidade.",
      "Ajudar o Controlador a responder aos pedidos dos titulares (acesso, correção, portabilidade e exclusão).",
      "Não vender os dados e não usar os dados para publicidade.",
    ],
  },
  {
    title: "5. Medidas de segurança",
    paragraphs: [],
    items: [
      "Criptografia das conexões (TLS) e das senhas.",
      "Controle de acesso por perfil e por clínica em cada consulta ao banco de dados.",
      "Validação de todas as entradas na API.",
      "Registro de erros com os textos e as imagens da tela mascarados.",
    ],
  },
  {
    title: "6. Suboperadores",
    paragraphs: [
      "O Controlador autoriza o Operador a usar os suboperadores da seção 6 da Política de Privacidade: provedor de nuvem e banco de dados, Cloudflare, Resend, Meta (WhatsApp Cloud API), OpenRouter, Sentry e Google Analytics.",
      "O Operador vai informar o Controlador antes de adicionar ou trocar um suboperador. O Controlador pode recusar a mudança e encerrar o contrato.",
      "Alguns suboperadores ficam fora do Brasil. Nesses casos, a transferência internacional segue o art. 33 da LGPD, com cláusulas contratuais de proteção de dados.",
    ],
  },
  {
    title: "7. Incidentes de segurança",
    paragraphs: [
      "Se acontecer um incidente de segurança com os dados do Controlador, o Operador vai informar o Controlador em até 48 horas depois de saber do incidente. A comunicação vai dizer quais dados e quais titulares o incidente afetou e quais medidas o Operador tomou.",
      "O Controlador é responsável por comunicar o incidente à ANPD e aos titulares, quando a LGPD exigir. O Operador vai ajudar com as informações necessárias.",
    ],
  },
  {
    title: "8. Exclusão e devolução dos dados",
    paragraphs: [
      "O Controlador pode excluir um aluno por completo na plataforma, em qualquer plano. A exclusão remove os dados e as fotos do aluno.",
      "No fim do contrato, o Controlador pode pedir uma cópia dos dados. Depois, o Operador vai excluir todos os dados do Controlador, fotos incluídas, exceto os dados que a lei obriga a guardar.",
    ],
  },
  {
    title: "9. Auditoria",
    paragraphs: [
      "O Controlador pode pedir as informações necessárias para verificar o cumprimento deste acordo. O Operador vai responder em um prazo razoável.",
    ],
  },
  {
    title: "10. Vigência e lei aplicável",
    paragraphs: [
      "Este acordo vale enquanto o contrato estiver ativo e enquanto o Operador tiver dados do Controlador. Este acordo segue a lei brasileira.",
    ],
  },
];

export default function DpaPage() {
  return (
    <>
      <h1 className="font-heading text-headline font-bold tracking-[-0.02em] text-foreground">
        Acordo de Tratamento de Dados (DPA)
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Versão de 1 de dezembro de 2026
      </p>
      <p className="mt-6 text-sm leading-[1.7] text-muted-foreground">
        Este acordo complementa os{" "}
        <Link href="/terms" className="text-primary underline">
          Termos de Uso
        </Link>{" "}
        e a{" "}
        <Link href="/privacy" className="text-primary underline">
          Política de Privacidade
        </Link>
        .
      </p>

      <div className="mt-10 space-y-8">
        {clauses.map((clause) => (
          <section key={clause.title} className="space-y-2">
            <h2 className="font-heading text-lg font-bold text-foreground">
              {clause.title}
            </h2>
            {clause.paragraphs.map((text) => (
              <p key={text} className="text-sm leading-[1.7] text-muted-foreground">
                {text}
              </p>
            ))}
            {clause.items ? (
              <ul className="list-disc space-y-1 pl-5 text-sm leading-[1.7] text-muted-foreground">
                {clause.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>

      <section className="mt-12 grid gap-8 border-t border-border pt-8 text-sm text-muted-foreground sm:grid-cols-2">
        {["Controlador (clínica ou coach)", "Operador (Progresso Coach)"].map(
          (party) => (
            <div key={party} className="space-y-6">
              <p className="font-semibold text-foreground">{party}</p>
              <p>Nome: ______________________________</p>
              <p>CPF/CNPJ: ___________________________</p>
              <p>Assinatura: _________________________</p>
              <p>Data: ____/____/______</p>
            </div>
          ),
        )}
      </section>
    </>
  );
}
