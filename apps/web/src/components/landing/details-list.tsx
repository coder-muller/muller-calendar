/*
 * The smaller things, as a quiet list: an icon, a name, a line. No cards and
 * no motion of their own. One of them is live: "Cores vivas" switches every
 * demo on the page to the vivid palette, the way it works in the app.
 */
import {
  IconFileImport,
  IconFingerprint,
  IconFlag,
  IconPalette,
  IconRepeat,
  IconShieldCheck,
} from "@tabler/icons-react"
import type { ReactNode } from "react"
import { useId } from "react"

import { Switch } from "@workspace/ui/components/switch"

import { Section } from "./section"
import { useStory } from "./story"

function Item({
  icon,
  title,
  titleId,
  control,
  children,
}: {
  icon: ReactNode
  title: string
  titleId?: string
  control?: ReactNode
  children: ReactNode
}) {
  return (
    <li className="flex min-w-0 flex-col gap-3">
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-[10px] border border-border bg-card text-foreground/80 [&_svg]:size-[18px]"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-h-6 items-center justify-between gap-3">
          <h3 id={titleId} className="text-[15px] leading-6 font-medium">
            {title}
          </h3>
          {control}
        </div>
        <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
          {children}
        </p>
      </div>
    </li>
  )
}

export function DetailsList() {
  const { vivid, setVivid } = useStory()
  const vividId = useId()

  return (
    <Section
      id="detalhes"
      title="E os detalhes do dia a dia."
      body="O que faz diferença depois da primeira semana de uso."
    >
      <ul className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-14">
        <Item
          icon={<IconPalette stroke={1.75} />}
          title="Cores vivas"
          titleId={vividId}
          control={
            <Switch
              checked={vivid}
              onCheckedChange={setVivid}
              aria-labelledby={vividId}
            />
          }
        >
          Tons mais firmes para separar os calendários de relance. Ligue e veja
          a página inteira mudar.
        </Item>
        <Item
          icon={<IconRepeat stroke={1.75} />}
          title="Eventos que se repetem"
        >
          Todo dia, toda semana ou todo mês. Ao editar, escolha mudar só este,
          os próximos ou todos.
        </Item>
        <Item icon={<IconFlag stroke={1.75} />} title="Feriados nacionais">
          Os feriados do Brasil chegam prontos em cada espaço novo, e você liga
          ou desliga nas configurações.
        </Item>
        <Item
          icon={<IconFingerprint stroke={1.75} />}
          title="Entrar com passkey"
        >
          Sem senha para lembrar: Touch ID, Face ID ou o celular confirmam que é
          você.
        </Item>
        <Item
          icon={<IconFileImport stroke={1.75} />}
          title="Importar do Google"
        >
          Traga a agenda que você já tem com o arquivo .ics ou .zip exportado do
          Google Agenda.
        </Item>
        <Item icon={<IconShieldCheck stroke={1.75} />} title="Auditoria">
          Quem entrou, quem mudou o quê e quando. O espaço guarda o registro
          completo.
        </Item>
      </ul>
    </Section>
  )
}
