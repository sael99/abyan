# Run inside a QGIS Python environment with the prepared vector layers and DEM.
import argparse
import json
import re
from pathlib import Path

from qgis.core import (
    QgsApplication, QgsCoordinateReferenceSystem, QgsCoordinateTransform,
    QgsLineSymbol, QgsPalLayerSettings, QgsProject, QgsRasterLayer, QgsRectangle,
    QgsSingleSymbolRenderer, QgsTextBufferSettings, QgsTextFormat, QgsVectorLayer,
    QgsVectorLayerSimpleLabeling,
)
from qgis.PyQt.QtGui import QColor, QFont

parser = argparse.ArgumentParser()
for name in ('hillshade', 'primary', 'secondary', 'waterways', 'seasonal', 'places', 'valleys', 'date', 'output'):
    parser.add_argument('--' + name, required=True)
args = parser.parse_args()
if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', args.date):
    parser.error('--date must be YYYY-MM-DD')
output = Path(args.output)
if output.exists():
    parser.error('Choose a new output directory')
output.mkdir(parents=True)
app = QgsApplication([], False)
app.initQgis()
from processing.core.Processing import Processing
import processing

Processing.initialize()
project = QgsProject.instance()
project.setCrs(QgsCoordinateReferenceSystem('EPSG:3857'))
project.setBackgroundColor(QColor('#e8e8db'))
hillshade = QgsRasterLayer(args.hillshade, 'Copernicus GLO-30')
if not hillshade.isValid():
    raise ValueError('Invalid hillshade raster')
project.addMapLayer(hillshade)

def add_vector(source, title, color, width=None, dashed=False, minimum=0):
    layer = QgsVectorLayer(source, title, 'ogr')
    if not layer.isValid() or 'label' not in layer.fields().names():
        raise ValueError(f'{title} requires a valid vector layer with a label field')
    if width is None:
        layer.renderer().symbol().setColor(QColor(color))
    else:
        symbol = QgsLineSymbol.createSimple({
            'line_color': color, 'line_width': str(width),
            'line_style': 'dash' if dashed else 'solid',
        })
        layer.setRenderer(QgsSingleSymbolRenderer(symbol))
    labels = QgsPalLayerSettings()
    labels.fieldName = 'label'
    labels.scaleVisibility = minimum > 0
    labels.minimumScale = minimum
    style = QgsTextFormat()
    style.setFont(QFont('Arial'))
    style.setSize(10)
    style.setColor(QColor('#17252b'))
    halo = QgsTextBufferSettings()
    halo.setEnabled(True)
    halo.setSize(0.8)
    halo.setColor(QColor('white'))
    style.setBuffer(halo)
    labels.setFormat(style)
    layer.setLabeling(QgsVectorLayerSimpleLabeling(labels))
    layer.setLabelsEnabled(True)
    project.addMapLayer(layer)

add_vector(args.waterways, 'Waterways', '#2075a4', 0.30, minimum=1200000)
add_vector(args.seasonal, 'Seasonal waterways', '#3689ad', 0.25, dashed=True, minimum=800000)
add_vector(args.secondary, 'Local roads', '#eee3c8', 0.35, minimum=450000)
add_vector(args.primary, 'Main roads', '#cb712c', 0.52, minimum=1000000)
add_vector(args.valleys, 'Named valleys', '#407797', 0.20, dashed=True, minimum=1200000)
add_vector(args.places, 'Places', '#234236')

west, south, east, north = 44.65, 12.60, 47.55, 15.05
geographic = QgsCoordinateReferenceSystem('EPSG:4326')
transform = QgsCoordinateTransform(geographic, project.crs(), project)
extent = transform.transformBoundingBox(QgsRectangle(west, south, east, north))
processing.run('native:tilesxyzdirectory', {
    'EXTENT': f'{extent.xMinimum()},{extent.xMaximum()},{extent.yMinimum()},{extent.yMaximum()} [EPSG:3857]',
    'ZOOM_MIN': 8, 'ZOOM_MAX': 15, 'DPI': 96, 'TILE_FORMAT': 0,
    'BACKGROUND_COLOR': QColor('#e8e8db'), 'OUTPUT_DIRECTORY': str(output / 'tiles'),
})
if not any((output / 'tiles' / '8').glob('*/*.png')):
    raise RuntimeError('QGIS did not generate the initial zoom level')
(output / 'manifest.json').write_text(json.dumps({
    'bounds': [[south, west], [north, east]], 'minZoom': 8, 'maxZoom': 15,
    'dataDate': args.date, 'sources': ['OpenStreetMap contributors via Geofabrik', 'Copernicus DEM GLO-30'],
}, indent=2), encoding='utf-8')

