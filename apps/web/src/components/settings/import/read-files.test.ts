import { describe, expect, test } from "bun:test"
import { strToU8, zipSync } from "fflate"

import {
  isIcsPath,
  readImportFiles,
} from "@/components/settings/import/read-files"

const ICS = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"

function zipFile(name: string, entries: Record<string, Uint8Array>): File {
  return new File([zipSync(entries)], name, { type: "application/zip" })
}

describe("isIcsPath", () => {
  test("keeps real .ics files and drops junk", () => {
    expect(isIcsPath("Pessoal.ics")).toBe(true)
    expect(isIcsPath("Takeout/Agenda/Trabalho.ICS")).toBe(true)
    expect(isIcsPath("__MACOSX/._Pessoal.ics")).toBe(false)
    expect(isIcsPath("._Pessoal.ics")).toBe(false)
    expect(isIcsPath("pasta/")).toBe(false)
    expect(isIcsPath("__MACOSX\\._Pessoal.ics")).toBe(false)
    expect(isIcsPath("Pasta\\Pessoal.ics")).toBe(true)
    expect(isIcsPath("Pasta\\.oculto.ics")).toBe(false)
    expect(isIcsPath("notas.txt")).toBe(false)
  })
})

describe("readImportFiles", () => {
  test("opens a .zip, keeping only the .ics files, sorted", async () => {
    const file = zipFile("export.zip", {
      "Trabalho_x@group.calendar.google.com.ics": strToU8(ICS),
      "Pessoal_u@gmail.com.ics": strToU8(ICS),
      "__MACOSX/._Pessoal_u@gmail.com.ics": strToU8("junk"),
      "leia-me.txt": strToU8("oi"),
    })
    const sources = await readImportFiles([file])
    expect(sources.map((source) => source.name)).toEqual([
      "Pessoal_u@gmail.com",
      "Trabalho_x@group.calendar.google.com",
    ])
    expect(sources.every((source) => source.ics === ICS)).toBe(true)
  })

  test("strips a UTF-8 byte order mark", async () => {
    const file = zipFile("export.zip", {
      "a.ics": strToU8(`﻿${ICS}`),
    })
    expect((await readImportFiles([file]))[0]?.ics).toBe(ICS)
  })

  test("a .zip with no .ics says so", async () => {
    const file = zipFile("vazio.zip", { "leia-me.txt": strToU8("oi") })
    const [source] = await readImportFiles([file])
    expect(source?.ics).toBeNull()
    expect(source?.error).toContain(".ics")
  })

  test("a broken .zip fails on its own row", async () => {
    const broken = new File(["não sou um zip"], "quebrado.zip")
    const plain = new File([ICS], "Agenda.ics")
    const sources = await readImportFiles([broken, plain])
    expect(sources[0]?.ics).toBeNull()
    expect(sources[0]?.error).not.toBeNull()
    expect(sources[1]).toEqual({ name: "Agenda", ics: ICS, error: null })
  })

  test("ignores anything that is not a .zip or .ics", async () => {
    expect(await readImportFiles([new File(["x"], "ferias.pdf")])).toEqual([])
  })
})
