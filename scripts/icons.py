from pathlib import Path
from PIL import Image, ImageDraw

out = Path("extension/public/icons")
out.mkdir(parents=True, exist_ok=True)
image = Image.new("RGBA", (512, 512))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((16, 16, 496, 496), radius=130, fill="#145b46")
draw.rounded_rectangle((24, 24, 488, 488), radius=124, outline="#4ca484", width=9)
draw.polygon(((280, 99), (143, 280), (234, 280), (212, 413), (374, 219), (283, 219)), fill="#d9fae4")
for size in (16, 32, 48, 128):
    image.resize((size, size), Image.Resampling.LANCZOS).save(out / f"icon{size}.png", optimize=True)
