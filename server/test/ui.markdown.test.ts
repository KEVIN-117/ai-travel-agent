// Motor de Markdown de la UI (ui/markdown.js). La salida del modelo no es confiable:
// cualquier HTML debe salir escapado y solo se permiten enlaces http(s) y mailto.
import { describe, expect, test } from 'bun:test'
import { renderMarkdown as md } from '../../ui/markdown.js'

describe('bloques', () => {
  test('texto vacío → nada', () => {
    expect(md('')).toBe('')
    expect(md('  \n\n ')).toBe('')
  })

  test('párrafos separados por línea en blanco; un salto simple es <br>', () => {
    expect(md('Hola\nmundo\n\nOtro párrafo')).toBe('<p>Hola<br>mundo</p><p>Otro párrafo</p>')
  })

  test('títulos: # → h3, ## → h4, ### o más → h5 (dentro de una burbuja de chat)', () => {
    expect(md('# Uno\n## Dos\n### Tres\n###### Seis')).toBe('<h3>Uno</h3><h4>Dos</h4><h5>Tres</h5><h5>Seis</h5>')
    expect(md('#sin espacio')).toBe('<p>#sin espacio</p>')
  })

  test('lista con viñetas (-, * o +) y formato dentro', () => {
    expect(md('- **Día 1:** Salar\n* Día 2\n+ Día 3')).toBe(
      '<ul><li><strong>Día 1:</strong> Salar</li><li>Día 2</li><li>Día 3</li></ul>',
    )
  })

  test('lista numerada; conserva el número inicial si no es 1', () => {
    expect(md('1. Uno\n2. Dos')).toBe('<ol><li>Uno</li><li>Dos</li></ol>')
    expect(md('3. Tres\n4. Cuatro')).toBe('<ol start="3"><li>Tres</li><li>Cuatro</li></ol>')
  })

  test('los ítems con sangría siguen en la misma lista (no hay listas anidadas)', () => {
    expect(md('- Día 1\n  - Mañana: salar')).toBe('<ul><li>Día 1</li><li>Mañana: salar</li></ul>')
  })

  test('una lista corta el párrafo anterior', () => {
    expect(md('Plan:\n- A\n- B')).toBe('<p>Plan:</p><ul><li>A</li><li>B</li></ul>')
  })

  test('bloque de código: sin formato, escapado y con su lenguaje', () => {
    expect(md('```ts\nconst a = **1** < 2\n```')).toBe(
      '<pre><code class="language-ts">const a = **1** &lt; 2</code></pre>',
    )
    expect(md('```\nsin cerrar')).toBe('<pre><code>sin cerrar</code></pre>')
  })

  test('cita y separador', () => {
    expect(md('> Lleva abrigo\n> de noche hiela\n\n---')).toBe('<blockquote>Lleva abrigo<br>de noche hiela</blockquote><hr>')
  })

  test('tabla con encabezado y formato en las celdas', () => {
    expect(md('| Día | Plan |\n|---|:---:|\n| 1 | **Salar** |\n| 2 | Lagunas |')).toBe(
      '<table><thead><tr><th>Día</th><th>Plan</th></tr></thead>' +
        '<tbody><tr><td>1</td><td><strong>Salar</strong></td></tr><tr><td>2</td><td>Lagunas</td></tr></tbody></table>',
    )
  })

  test('líneas con | pero sin separador no son tabla', () => {
    expect(md('a | b')).toBe('<p>a | b</p>')
  })
})

describe('en línea', () => {
  test('negrita, cursiva, tachado y código', () => {
    expect(md('**negrita** __también__ *cursiva* _así_ ~~no~~ `código`')).toBe(
      '<p><strong>negrita</strong> <strong>también</strong> <em>cursiva</em> <em>así</em> <del>no</del> <code>código</code></p>',
    )
  })

  test('negrita y cursiva juntas', () => {
    expect(md('***ambas***')).toBe('<p><strong><em>ambas</em></strong></p>')
  })

  test('los guiones bajos dentro de palabras no son cursiva', () => {
    expect(md('usa save_trip y get_weather')).toBe('<p>usa save_trip y get_weather</p>')
  })

  test('dentro del código no se aplica formato', () => {
    expect(md('`**x** _y_`')).toBe('<p><code>**x** _y_</code></p>')
  })

  test('un asterisco suelto queda como texto', () => {
    expect(md('5 * 3 = 15')).toBe('<p>5 * 3 = 15</p>')
  })

  test('enlaces http(s) y mailto se abren en otra pestaña', () => {
    expect(md('[OpenWeather](https://openweathermap.org/city?id=1&u=2)')).toBe(
      '<p><a href="https://openweathermap.org/city?id=1&amp;u=2" target="_blank" rel="noopener noreferrer">OpenWeather</a></p>',
    )
    expect(md('[escríbenos](mailto:hola@example.com)')).toContain('href="mailto:hola@example.com"')
    expect(md('[Uyuni](https://es.wikipedia.org/wiki/Uyuni_(ciudad))')).toContain('href="https://es.wikipedia.org/wiki/Uyuni_(ciudad)"')
  })
})

describe('seguridad', () => {
  test('el HTML sale escapado', () => {
    const html = md('<script>alert(1)</script> <img src=x onerror=alert(1)>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
    expect(html).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=x onerror=alert(1)&gt;</p>')
  })

  test('enlaces javascript:, data: o relativos quedan como texto, sin href', () => {
    for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '/api/packages']) {
      const html = md(`[clic](${url})`)
      expect(html).not.toContain('<a')
      expect(html).toBe('<p>clic</p>')
    }
  })

  test('una comilla en la URL no rompe el atributo', () => {
    const html = md('[x](https://e.com/" onmouseover="alert(1))')
    expect(html).not.toContain('" onmouseover')
  })

  test('el lenguaje del bloque de código no puede inyectar atributos', () => {
    expect(md('```x" onclick="alert(1)\ncode\n```')).toBe('<pre><code>code</code></pre>')
  })
})
