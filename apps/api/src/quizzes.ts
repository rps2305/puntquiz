import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { Prisma } from '@prisma/client'
import type { Quiz, Round, Question } from '@prisma/client'
import type { MediaDto, MusicConfigDto, OptionDto, QuestionDto, QuizDetailDto, QuizListItemDto, QuizSummaryDto, RoundDto } from '@puntquiz/contracts'
import { AuthedRequest, HostGuard } from './auth'
import { MediaItem, embedUrl, validateMedia } from './media'
import { musicMax, normaliseMusic, validateMusic } from './music'
import { normaliseSettings } from './powerups'
import { PrismaService } from './prisma.service'
import { RedisService } from './redis.service'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I

function newCode() {
  let s = ''
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  return s
}

export type FullQuiz = Quiz & { rounds: (Round & { questions: Question[] })[] }

/** Players only get media flagged for phones; the quizmaster (and everyone after reveal) gets all of it. */
export function toMediaDtos(raw: unknown, all: boolean): MediaDto[] {
  const items = (Array.isArray(raw) ? raw : []) as MediaItem[]
  return items
    .filter((m) => all || m.players)
    .map((m) => ({ ...m, src: m.kind === 'youtube' ? embedUrl(m) : m.assetId ? `/api/media/${m.assetId}` : m.url! }))
}

export function toQuestionDto(q: Question, withCorrect: boolean): QuestionDto {
  return {
    id: q.id,
    number: q.number,
    text: q.text,
    type: q.type,
    options: q.options as unknown as OptionDto[],
    points: q.points,
    seconds: q.seconds,
    explanation: withCorrect ? q.explanation : undefined,
    bankQuestionId: withCorrect ? q.bankQuestionId : undefined,
    media: toMediaDtos(q.media, withCorrect),
    hint: withCorrect ? q.hint : undefined,
    music: withCorrect && q.type === 'MUSIC' ? (q.config as unknown as MusicConfigDto) : undefined,
    correct: withCorrect ? (q.correct as unknown as string[]) : undefined,
  }
}

export function toSummary(q: Quiz, questionCount: number): QuizSummaryDto {
  return {
    id: q.id,
    title: q.title,
    description: q.description,
    joinCode: q.joinCode,
    mode: q.mode,
    status: q.status,
    revealMode: q.revealMode,
    maxTeamSize: q.maxTeamSize,
    minTeamSize: q.minTeamSize,
    powerUps: normaliseSettings(q.powerUps),
    joinMethod: 'OPEN',
    questionCount,
  }
}

export function toDetail(q: FullQuiz): QuizDetailDto {
  const rounds: RoundDto[] = q.rounds
    .sort((a, b) => a.number - b.number)
    .map((r) => ({
      id: r.id,
      number: r.number,
      title: r.title,
      category: r.category,
      kind: r.kind,
      openRounds: r.openRounds,
      questions: r.questions.sort((a, b) => a.number - b.number).map((x) => toQuestionDto(x, true)),
    }))
  return { ...toSummary(q, rounds.reduce((n, r) => n + r.questions.length, 0)), rounds }
}

interface QuizInput {
  title: string
  description?: string | null
  mode?: 'INDIVIDUAL' | 'TEAM'
  revealMode?: 'ROUND' | 'QUESTION'
  maxTeamSize?: number
  powerUps?: { types?: string[]; uses?: number } | null
  rounds?: {
    title: string
    category?: string | null
    kind?: 'STANDARD' | 'PICTURE'
    openRounds?: number
    questions: {
      text: string
      type?: 'MC' | 'MULTI' | 'OPEN' | 'MUSIC'
      media?: unknown
      hint?: string | null
      config?: Partial<MusicConfigDto> | null
      options: { id: string; text: string }[]
      correct: string[]
      points?: number
      seconds?: number
      explanation?: string | null
      bankQuestionId?: string | null
    }[]
  }[]
}

function validate(input: QuizInput) {
  if (!input.title?.trim()) throw new BadRequestException('Geef de quiz een titel')
  for (const [ri, r] of (input.rounds ?? []).entries()) {
    if (!r.title?.trim()) throw new BadRequestException(`Ronde ${ri + 1} heeft een titel nodig`)
    if (r.kind === 'PICTURE') {
      if (ri === (input.rounds ?? []).length - 1) throw new BadRequestException(`Ronde ${ri + 1}: een beeldronde blijft open tijdens latere rondes en kan dus niet de laatste zijn`)
      if (!r.questions.length) throw new BadRequestException(`Ronde ${ri + 1}: een beeldronde heeft minstens één vraag nodig`)
      const n = Number(r.openRounds ?? 1)
      if (!Number.isInteger(n) || n < 1 || n > 3) throw new BadRequestException(`Ronde ${ri + 1}: een beeldronde blijft 1 tot 3 volgende rondes open`)
    }
    for (const [qi, q] of r.questions.entries()) {
      const where = `Ronde ${ri + 1}, vraag ${qi + 1}`
      if (!q.text?.trim()) throw new BadRequestException(`${where}: de vraagtekst ontbreekt`)
      const mv = validateMedia(q.media)
      if ('error' in mv) throw new BadRequestException(`${where}: ${mv.error}`)
      if (q.type === 'MUSIC') {
        const err = validateMusic(q.config)
        if (err) throw new BadRequestException(`${where}: ${err}`)
        if (q.seconds !== undefined && !(q.seconds >= 5 && q.seconds <= 600)) throw new BadRequestException(`${where}: de tijd moet tussen 5 en 600 seconden liggen`)
        continue
      }
      if (q.type === 'OPEN') {
        // Open text: `correct` = accepted answers (auto-accepted on exact match, others go to peer review)
        const acc = (q.correct ?? []).map((a) => String(a).trim()).filter(Boolean)
        if (!acc.length || acc.length > 10 || acc.some((a) => a.length > 100)) throw new BadRequestException(`${where}: geef 1 tot 10 geaccepteerde antwoorden op (max 100 tekens)`)
        if (q.points !== undefined && !(q.points >= 0)) throw new BadRequestException(`${where}: ongeldig aantal punten`)
        if (q.seconds !== undefined && !(q.seconds >= 5 && q.seconds <= 600)) throw new BadRequestException(`${where}: de tijd moet tussen 5 en 600 seconden liggen`)
        continue
      }
      const ids = q.options.map((o) => o.id)
      if (q.options.length < 2 || q.options.some((o) => !o.text?.trim()))
        throw new BadRequestException(`${where}: minstens 2 ingevulde antwoordopties nodig`)
      if (new Set(ids).size !== ids.length) throw new BadRequestException(`${where}: dubbele antwoordopties`)
      if (!q.correct?.length || q.correct.some((c) => !ids.includes(c)))
        throw new BadRequestException(`${where}: markeer minstens één juist antwoord`)
      if ((q.type ?? 'MC') === 'MC' && q.correct.length !== 1)
        throw new BadRequestException(`${where}: een meerkeuzevraag heeft precies één juist antwoord`)
      if (q.points !== undefined && !(q.points >= 0)) throw new BadRequestException(`${where}: ongeldig aantal punten`)
      if (q.seconds !== undefined && !(q.seconds >= 5 && q.seconds <= 600))
        throw new BadRequestException(`${where}: de tijd moet tussen 5 en 600 seconden liggen`)
    }
  }
}

@Injectable()
export class QuizzesService {
  constructor(
    readonly prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async full(id: string): Promise<FullQuiz> {
    const q = await this.prisma.quiz.findUnique({
      where: { id },
      include: { rounds: { include: { questions: true } } },
    })
    if (!q) throw new NotFoundException('Quiz niet gevonden')
    return q
  }

  async assertHost(id: string, req: AuthedRequest) {
    const q = await this.full(id)
    if (q.hostId !== req.user.id && !req.user.isAdmin) throw new ForbiddenException('Dit is niet jouw quiz')
    return q
  }

  /** Deletes the quiz with everything played in it. Questions in the bank and player accounts stay. */
  async remove(id: string) {
    await this.prisma.$transaction(async (tx) => {
      // Checked and deleted in one statement, so a quiz that starts at this moment is never removed.
      const gone = await tx.quiz.deleteMany({ where: { id, status: { not: 'LIVE' } } })
      if (!gone.count) throw new BadRequestException('Deze quiz is nu bezig. Beëindig de quiz eerst.')
      await tx.powerUpUse.deleteMany({ where: { quizId: id } }) // the only table without a cascade
    })
    await this.redis.del(`room:${id}:state`, `room:${id}:revealed`)
  }

  async create(host: string, input: QuizInput) {
    validate(input)
    for (let i = 0; i < 5; i++) {
      try {
        const quiz = await this.prisma.quiz.create({
          data: {
            title: input.title.trim(),
            description: input.description ?? null,
            mode: input.mode ?? 'INDIVIDUAL',
            revealMode: input.revealMode ?? 'ROUND',
            maxTeamSize: Math.min(Math.max(input.maxTeamSize ?? 5, 3), 12),
            powerUps: (normaliseSettings(input.powerUps) ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue,
            hostId: host,
            joinCode: newCode(),
          },
        })
        await this.replaceContent(quiz.id, input)
        return this.full(quiz.id)
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002') throw e // retry on join-code collision only
      }
    }
    throw new BadRequestException('Er kon geen quizcode worden gemaakt; probeer het opnieuw')
  }

  async update(id: string, input: QuizInput) {
    validate(input)
    const q = await this.full(id)
    if (q.status === 'LIVE' || q.status === 'FINISHED')
      throw new BadRequestException('Een quiz die begonnen is, kun je niet meer bewerken')
    await this.prisma.quiz.update({
      where: { id },
      data: {
        editedAt: new Date(),
        title: input.title.trim(),
        description: input.description ?? null,
        mode: input.mode ?? q.mode,
        revealMode: input.revealMode ?? q.revealMode,
        maxTeamSize: Math.min(Math.max(input.maxTeamSize ?? q.maxTeamSize, 3), 12),
        ...('powerUps' in input ? { powerUps: (normaliseSettings(input.powerUps) ?? Prisma.JsonNull) as unknown as Prisma.InputJsonValue } : {}),
      },
    })
    if (input.rounds) await this.replaceContent(id, input)
    return this.full(id)
  }

  private async replaceContent(quizId: string, input: QuizInput) {
    const assetIds = (input.rounds ?? []).flatMap((r) => r.questions.flatMap((q) => ((validateMedia(q.media) as { items: MediaItem[] }).items ?? []).map((m) => m.assetId))).filter((x): x is string => !!x)
    if (assetIds.length) {
      const have = new Set((await this.prisma.mediaAsset.findMany({ where: { id: { in: assetIds } }, select: { id: true } })).map((a) => a.id))
      if (assetIds.some((a) => !have.has(a))) throw new BadRequestException('Een geüpload mediabestand is niet gevonden; upload het opnieuw')
    }
    const wanted = (input.rounds ?? []).flatMap((r) => r.questions.map((q) => q.bankQuestionId)).filter((x): x is string => !!x)
    const validBank = new Set((await this.prisma.bankQuestion.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((b) => b.id))
    await this.prisma.$transaction(async (tx) => {
      await tx.round.deleteMany({ where: { quizId } })
      for (const [ri, r] of (input.rounds ?? []).entries()) {
        const round = await tx.round.create({
          data: { quizId, number: ri + 1, title: r.title.trim(), category: r.category ?? null, kind: r.kind === 'PICTURE' ? 'PICTURE' : 'STANDARD', openRounds: r.kind === 'PICTURE' ? Math.min(3, Math.max(1, Math.round(Number(r.openRounds ?? 1)))) : 0 },
        })
        await tx.question.createMany({
          data: r.questions.map((q, qi) => ({
            bankQuestionId: q.bankQuestionId && validBank.has(q.bankQuestionId) ? q.bankQuestionId : null,
            hint: q.hint?.trim().slice(0, 300) || null,
            media: ((validateMedia(q.media) as { items: MediaItem[] }).items.length ? (validateMedia(q.media) as { items: MediaItem[] }).items : undefined) as unknown as Prisma.InputJsonValue | undefined,
            config: (q.type === 'MUSIC' ? normaliseMusic(q.config ?? {}) : undefined) as unknown as Prisma.InputJsonValue | undefined,
            roundId: round.id,
            number: qi + 1,
            text: q.text.trim(),
            type: q.type ?? 'MC',
            options: (q.type === 'OPEN' || q.type === 'MUSIC' ? [] : q.options.map((o) => ({ id: o.id, text: o.text.trim() }))) as Prisma.InputJsonValue,
            correct: (q.type === 'OPEN' ? q.correct.map((a) => String(a).trim()).filter(Boolean) : q.type === 'MUSIC' ? [] : q.correct) as Prisma.InputJsonValue,
            points: q.type === 'MUSIC' ? musicMax(normaliseMusic(q.config ?? {})) : (q.points ?? 1),
            seconds: q.seconds ?? 30,
            explanation: q.explanation ?? null,
          })),
        })
      }
    })
  }
}

@Controller('quizzes')
@UseGuards(HostGuard)
export class QuizzesController {
  constructor(private quizzes: QuizzesService) {}

  @Get()
  async mine(@Req() req: AuthedRequest): Promise<QuizListItemDto[]> {
    const list = await this.quizzes.prisma.quiz.findMany({
      where: req.user.isAdmin ? {} : { hostId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: { rounds: { include: { _count: { select: { questions: true } } } } },
    })
    return list.map((q) => ({
      ...toSummary(q, q.rounds.reduce((n, r) => n + r._count.questions, 0)),
      createdAt: q.createdAt.toISOString(),
      editedAt: q.editedAt?.toISOString() ?? null,
    }))
  }

  @Post()
  async create(@Req() req: AuthedRequest, @Body() body: QuizInput) {
    if (req.user.isGuest) throw new ForbiddenException('Maak een account om quizzen te maken')
    return toDetail(await this.quizzes.create(req.user.id, body))
  }

  /** Import a quiz from the export format (JSON backup / scripting, spec §19). */
  @Post('import')
  async importQuiz(@Req() req: AuthedRequest, @Body() body: QuizInput) {
    if (req.user.isGuest) throw new ForbiddenException('Maak een account om quizzen te maken')
    return toDetail(await this.quizzes.create(req.user.id, { ...body, title: body.title }))
  }

  @Get(':id/export')
  async exportQuiz(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const q = toDetail(await this.quizzes.assertHost(id, req))
    const out = {
      format: 'puntquiz.quiz.v1',
      title: q.title,
      description: q.description,
      mode: q.mode,
      revealMode: q.revealMode,
      maxTeamSize: q.maxTeamSize,
      powerUps: q.powerUps,
      rounds: q.rounds.map((r) => ({
        title: r.title,
        category: r.category,
        kind: r.kind,
        openRounds: r.openRounds,
        questions: r.questions.map((x) => ({ text: x.text, type: x.type, options: x.options, correct: x.correct, points: x.points, seconds: x.seconds, explanation: x.explanation ?? null, media: x.media?.map(({ src: _s, ...m }) => m), hint: x.hint ?? undefined, config: x.music ?? undefined })),
      })),
    }
    res.setHeader('content-disposition', `attachment; filename="${q.title.replace(/[^\w.-]+/g, '_')}.json"`)
    res.json(out)
  }

  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    return toDetail(await this.quizzes.assertHost(id, req))
  }

  @Put(':id')
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: QuizInput) {
    await this.quizzes.assertHost(id, req)
    return toDetail(await this.quizzes.update(id, body))
  }

  @Delete(':id')
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.quizzes.assertHost(id, req)
    await this.quizzes.remove(id)
    return { ok: true }
  }

  @Post(':id/publish')
  async publish(@Req() req: AuthedRequest, @Param('id') id: string) {
    const q = await this.quizzes.assertHost(id, req)
    if (q.status !== 'DRAFT' && q.status !== 'SCHEDULED') throw new BadRequestException('De quiz is al begonnen')
    if (q.rounds.every((r) => r.questions.length === 0)) throw new BadRequestException('Voeg eerst minstens één vraag toe')
    await this.quizzes.prisma.quiz.update({ where: { id }, data: { status: 'SCHEDULED' } })
    return toDetail(await this.quizzes.full(id))
  }
}
