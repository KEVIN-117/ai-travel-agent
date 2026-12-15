import { describe, expect, test } from 'bun:test'
import { ConfigError, loadConfig } from '../src/config'

const BASE = { LLM_API_KEY: 'sk-secreta', LLM_MODEL: 'modelo-x', OPENWEATHER_API_KEY: 'owm-secreta' }

const errorOf = (env: Record<string, string>) => {
  try {
    loadConfig(env)
  } catch (e) {
    return e as ConfigError
  }
  throw new Error('se esperaba un ConfigError')
}

describe('loadConfig', () => {
  test('por defecto usa OpenAI con su URL del catálogo', () => {
    expect(loadConfig(BASE)).toEqual({
      llm: { provider: 'openai', apiKey: 'sk-secreta', model: 'modelo-x', baseUrl: 'https://api.openai.com/v1' },
      openweatherApiKey: 'owm-secreta',
      agentName: '',
    })
  })

  test('cambiar de proveedor es cambiar LLM_PROVIDER (sin importar mayúsculas ni espacios)', () => {
    expect(loadConfig({ ...BASE, LLM_PROVIDER: ' Anthropic ' }).llm).toMatchObject({
      provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1',
    })
    expect(loadConfig({ ...BASE, LLM_PROVIDER: 'gemini' }).llm.baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta')
  })

  test('LLM_BASE_URL reemplaza la URL del catálogo; AGENT_NAME se recorta', () => {
    const c = loadConfig({ ...BASE, LLM_BASE_URL: ' https://proxy.example/v1 ', AGENT_NAME: '  Wayra ' })
    expect(c.llm.baseUrl).toBe('https://proxy.example/v1')
    expect(c.agentName).toBe('Wayra')
  })

  test('ollama no necesita clave', () => {
    const c = loadConfig({ LLM_PROVIDER: 'ollama', LLM_MODEL: 'llama3.2', OPENWEATHER_API_KEY: 'o' })
    expect(c.llm).toEqual({ provider: 'ollama', apiKey: '', model: 'llama3.2', baseUrl: 'http://localhost:11434/v1' })
  })

  test('nombra todas las que faltan a la vez (vacías o solo espacios también faltan)', () => {
    const err = errorOf({ LLM_MODEL: '   ' })
    expect(err).toBeInstanceOf(ConfigError)
    expect(err.missing).toEqual(['LLM_API_KEY', 'LLM_MODEL', 'OPENWEATHER_API_KEY'])
    expect(err.message).toContain('LLM_API_KEY, LLM_MODEL, OPENWEATHER_API_KEY')
    expect(err.message).toContain('.env.example')
  })

  test('un proveedor desconocido lista los que hay', () => {
    const err = errorOf({ ...BASE, LLM_PROVIDER: 'skynet' })
    expect(err.message).toContain('LLM_PROVIDER "skynet" no existe')
    expect(err.message).toContain('anthropic')
    expect(err.message).toContain('gemini')
  })

  test('openai-compatible exige LLM_BASE_URL', () => {
    expect(errorOf({ ...BASE, LLM_PROVIDER: 'openai-compatible' }).missing).toEqual(['LLM_BASE_URL'])
    expect(loadConfig({ ...BASE, LLM_PROVIDER: 'openai-compatible', LLM_BASE_URL: 'http://lm.local:1234/v1' }).llm.baseUrl)
      .toBe('http://lm.local:1234/v1')
  })

  test('LLM_BASE_URL inválida es un error', () => {
    expect(() => loadConfig({ ...BASE, LLM_BASE_URL: 'api.openai.com' })).toThrow(ConfigError)
  })

  test('el mensaje de error nunca incluye valores', () => {
    const err = errorOf({ ...BASE, LLM_MODEL: '', LLM_BASE_URL: 'ftp://sk-secreta' })
    expect(err.message).not.toContain('sk-secreta')
  })
})
