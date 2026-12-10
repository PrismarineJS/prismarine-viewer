function portalShader (zip) {
  const source = name => zip.readAsText('assets/minecraft/shaders/' + name)
  const fragment = source('core/rendertype_end_portal.fsh')
  const colors = fragment.match(/const vec3\[\] COLORS = vec3\[\]\(([\s\S]*?)\);/)[1].match(/vec3\([^)]*\)/g)
  const layer = fragment.slice(fragment.indexOf('const mat4 SCALE_TRANSLATE'), fragment.indexOf('layout(location = 0) out'))
  const matrix = source('include/matrix.glsl')
  return {
    vertexShader: 'varying vec4 texProj0; void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);texProj0=gl_Position;texProj0.xy=(gl_Position.xy+gl_Position.ww)*0.5;}',
    fragmentShader: [
      'varying vec4 texProj0; uniform sampler2D Sampler0, Sampler1; uniform float GameTime;',
      matrix, layer, 'void main(){ vec3 color=texture2DProj(Sampler0,texProj0).rgb*' + colors[0] + ';',
      ...colors.map((color, i) => '#if PORTAL_LAYERS > ' + i + '\ncolor+=texture2DProj(Sampler1,texProj0*end_portal_layer(' + (i + 1) + '.0)).rgb*' + color + ';\n#endif'),
      'gl_FragColor=vec4(color,1.0);}'
    ].join('\n')
  }
}
module.exports = { portalShader }
