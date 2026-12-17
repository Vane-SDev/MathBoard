'use client'

import {
  DefaultColorStyle,
  DefaultStylePanel,
  StylePanelArrowheadPicker,
  StylePanelArrowKindPicker,
  StylePanelButtonPicker,
  StylePanelDashPicker,
  StylePanelFillPicker,
  StylePanelFontPicker,
  StylePanelGeoShapePicker,
  StylePanelLabelAlignPicker,
  StylePanelOpacityPicker,
  StylePanelSection,
  StylePanelSizePicker,
  StylePanelSplinePicker,
  StylePanelTextAlignPicker,
  getColorStyleItems,
  useEditor,
  useStylePanelContext,
  useTranslation,
  useValue,
  type TLUiStylePanelProps,
} from 'tldraw'

// tldraw ya trae 'white' en el esquema (la sala y el Worker lo aceptan), pero lo esconde del panel
// porque sobre fondo blanco no se ve. Lo sumamos al final para escribir sobre figuras oscuras.
function ColorConBlanco() {
  const editor = useEditor()
  const { styles } = useStylePanelContext()
  const msg = useTranslation()
  const color = styles.get(DefaultColorStyle)
  const items = useValue(
    'colores con blanco',
    () => [...getColorStyleItems(editor.getCurrentTheme().colors[editor.getColorMode()]), { value: 'white', icon: 'color' }],
    [editor],
  )
  if (color === undefined) return null
  return <StylePanelButtonPicker title={msg('style-panel.color')} uiType="color" style={DefaultColorStyle} items={items} value={color} />
}

// Mismo panel que el de tldraw (también se usa en el celular), solo cambia el selector de color.
export function PanelEstilos(props: TLUiStylePanelProps) {
  return (
    <DefaultStylePanel {...props}>
      <StylePanelSection>
        <ColorConBlanco />
        <StylePanelOpacityPicker />
      </StylePanelSection>
      <StylePanelSection>
        <StylePanelFillPicker />
        <StylePanelDashPicker />
        <StylePanelSizePicker />
      </StylePanelSection>
      <StylePanelSection>
        <StylePanelFontPicker />
        <StylePanelTextAlignPicker />
        <StylePanelLabelAlignPicker />
      </StylePanelSection>
      <StylePanelSection>
        <StylePanelGeoShapePicker />
        <StylePanelArrowKindPicker />
        <StylePanelArrowheadPicker />
        <StylePanelSplinePicker />
      </StylePanelSection>
    </DefaultStylePanel>
  )
}
