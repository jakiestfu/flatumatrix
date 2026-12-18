import { useState, useEffect, lazy, Suspense, type ComponentProps } from 'react'
import { BookOpen, Github, ArrowUpRight, FileCode2, PackageOpen, Star } from 'lucide-react'
import { repository } from '../../../package.json' with { type: 'json' }
import { Crest } from './components/flight'
import { CopyCode } from './Install'
import { install } from './examples'
import { ToggleGroup, ToggleGroupItem } from './components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const githubUrl = repository.url.replace(/\.git$/, '')

export function GitHubStar() {
  return (
    <Button variant="ghost" size="sm" asChild>
      <a
        className="github-star"
        aria-label="Star on GitHub"
        title="Star Flatumatrix on GitHub"
        href={githubUrl}
        target="_blank"
        rel="noreferrer"
      >
        <Star aria-hidden fill="currentColor" />
        <span>Star on GitHub</span>
        <Github aria-hidden />
      </a>
    </Button>
  )
}

const files = import.meta.glob<string>(
  [
    '../../../packages/core/src/*.ts',
    '../../../packages/web/src/*.ts',
    '../../../packages/cli/flatumatrix.mjs',
  ],
  { query: '?raw', import: 'default' },
)

function Source() {
  const [path, setPath] = useState('../../../packages/core/src/engine.ts')
  const [source, setSource] = useState('')
  useEffect(() => {
    let current = true
    setSource('')
    files[path]().then(
      (text) => {
        if (current) setSource(text)
      },
      () => {
        if (current) setSource('Source unavailable. Reopen to retry.')
      },
    )
    return () => {
      current = false
    }
  }, [path])
  return (
    <>
      <DialogTitle>Flatumatrix / Source</DialogTitle>
      <DialogDescription>
        The engine runs locally. No samples, no telemetry, no need to open a window.
      </DialogDescription>
      <Select value={path} onValueChange={setPath}>
        <SelectTrigger aria-label="Source file" className="w-full font-mono">
          <FileCode2 />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.keys(files)
            .sort()
            .map((file) => (
              <SelectItem value={file} key={file}>
                {file.split('packages/')[1]}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <pre
        tabIndex={0}
        className="h-[47dvh] overflow-auto rounded-sm border bg-background p-4 font-mono text-xs leading-5 text-teal-100"
      >
        {source || 'Loading…'}
      </pre>
      <Button variant="outline" asChild>
        <a href={githubUrl} target="_blank" rel="noreferrer">
          <Github /> View Flatumatrix on GitHub <ArrowUpRight />
        </a>
      </Button>
    </>
  )
}

const abstractUrl = 'https://doi.org/10.1121/10.0007996'
// The package READMEs are compiled at build time. Opening Help never fetches
// remote content or evaluates user-authored Markdown.
const docs = {
  'Web API': lazy(() => import('../../../packages/web/README.md')),
  Core: lazy(() => import('../../../packages/core/README.md')),
  CLI: lazy(() => import('../../../packages/cli/README.md')),
}
type Section = 'Intro' | keyof typeof docs

function Code({ className, children }: ComponentProps<'code'>) {
  if (!className || typeof children !== 'string') return <code>{children}</code>
  return (
    <>
      <span className="doc-language">
        {className.replace('language-', '')}
        <CopyCode label="code example" value={children.trimEnd()} />
      </span>
      <code>{children}</code>
    </>
  )
}

export function Guide({ openInstall }: { openInstall: () => void }) {
  const [section, setSection] = useState<Section>('Intro')
  const Doc = section === 'Intro' ? null : docs[section]
  const command = install('TypeScript', 'pnpm')
  return (
    <nav>
      <Dialog
        onOpenChange={(open) => {
          if (open) setSection('Intro')
        }}
      >
        <DialogTrigger asChild>
          <Button variant="ghost" aria-label="Help" aria-keyshortcuts="H">
            <BookOpen />
            <span>
              <u>H</u>elp
            </span>
          </Button>
        </DialogTrigger>
        <DialogContent className={Doc ? 'manual about-lab doc-view' : 'manual about-lab'}>
          <div className="install-title">
            <Crest />
            <div>
              <DialogTitle>{Doc ? 'Code reference' : 'Built for… science.'}</DialogTitle>
              <DialogDescription>IAF　/　Institute of Applied Flatulence</DialogDescription>
            </div>
          </div>
          <ToggleGroup
            className="help-sections"
            type="single"
            aria-label="Help sections"
            value={section}
            onValueChange={(next) => {
              if (next) setSection(next as Section)
            }}
          >
            {['Intro', ...Object.keys(docs)].map((label) => (
              <ToggleGroupItem key={label} value={label}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {Doc ? (
            <article
              className="api-docs"
              key={section}
              tabIndex={0}
              aria-label={section + ' documentation'}
            >
              <Suspense fallback={<p>Loading reference…</p>}>
                <Doc components={{ code: Code }} />
              </Suspense>
            </article>
          ) : (
            <div className="about-summary">
              <p>
                We built F.A.R.T. with Codex to give one little noise its very own acoustics lab.
                Hold <kbd>Space</kbd> to hear Flatumatrix at work. The “valve” you’re watching is
                Sphinctron.
              </p>
              <div className="install-row">
                <pre>
                  <code>{command}</code>
                </pre>
                <CopyCode value={command} label="install command" />
              </div>
              <DialogClose asChild>
                <Button className="about-install" onClick={openInstall}>
                  <PackageOpen /> Install &amp; try your sound
                </Button>
              </DialogClose>
              <div className="about-paper">
                <h3>A one-person brass section</h3>
                <p>
                  David Ancalle and colleagues linked pitch to vibrating tissue, much like a trumpet
                  player’s lips. That’s the idea behind our synth.
                </p>
                <a
                  href={abstractUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Read the meeting abstract"
                >
                  Physics of flatulence · JASA, 2021 <ArrowUpRight />
                </a>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline" aria-label="Source code">
            <Github />
            <span>Source</span>
          </Button>
        </DialogTrigger>
        <DialogContent className="source-viewer sm:max-w-3xl">
          <Source />
        </DialogContent>
      </Dialog>
    </nav>
  )
}

const headline =
  'Ancalle et al. deploy high-speed cameras to investigate an unscheduled brass solo    ◆    Findings link pitch to vibrating tissue    ◆    JASA 150  /  A164    ◆    '
export function Research() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          className="research"
          aria-label="Research"
          title="Open the research record"
          variant="ghost"
          size="sm"
        >
          <BookOpen /> <span>Research</span>
          <span className="newswire" aria-hidden="true">
            <b>
              {headline}
              {headline}
            </b>
          </span>
          <ArrowUpRight />
        </Button>
      </DialogTrigger>
      <DialogContent className="manual">
        <DialogTitle>Research record / 01</DialogTitle>
        <DialogDescription>
          Acoustical Society of America · Meeting abstract · October 2021
        </DialogDescription>
        <h3>Physics of flatulence</h3>
        <p>
          David Ancalle et al. · Journal of the Acoustical Society of America, volume 150, A164.
        </p>
        <p>
          The authors combined high-speed video with sound recordings and attributed the pitch to
          vibrating tissue. Their comparison to a brass player’s lips motivates the pressure-driven
          oscillator in this instrument.
        </p>
        <h3>What the display measures</h3>
        <p>
          The aperture, pressure and flow readings come from the synthesizer. The 3D chamber uses
          those values to drive a separate grid simulation. The geometry, colors and moisture alarms
          are illustrative. The study did not test this instrument.
        </p>
        <Button asChild variant="outline">
          <a href={abstractUrl} target="_blank" rel="noreferrer">
            Read the abstract <ArrowUpRight />
          </a>
        </Button>
      </DialogContent>
    </Dialog>
  )
}
