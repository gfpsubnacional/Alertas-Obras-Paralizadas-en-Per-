/* Imágenes del Sistema Satelital Peruano (CONIDA) para el visor de seguimiento satelital.
   Carpeta en Google Drive: "Imagenes PeruSat - OP"
   https://drive.google.com/drive/folders/1iZPpyfzjRQMSBHgUsFEp268HyxJbwQh_

   Cada línea es [nombre del archivo, ID del archivo en Drive]. El visor toma del
   nombre el código INFOBRAS, el tramo, la fecha y el sensor, con el formato
   CODIGO_CUI_[T1_]AAAAMMDD_SENSOR (PER1 = PeruSat-1, SPOT6 = SPOT-6).
   Para sumar una imagen: súbela a la carpeta, copia su ID desde "Compartir >
   Copiar vínculo" (lo que va entre /d/ y /view) y agrega una línea aquí.
   La carpeta debe seguir compartida como "Cualquier persona con el vínculo". */
window.PERUSAT_DRIVE = [
  ["52010_2186942_20250214_SPOT6.jpg", "1jR6tJvwBoaALlu7Jn3BpftfnmPG4TrsN"],
  ["81363_2234988_20260821_PER1.jpg", "1SvEcCAky-6FtY9P7-7LPKh2gHwbijdP2"],
  ["91876_2234362_T1_20260712_PER1.jpg", "13YJSsBDwEC9xc5NtDYO3ROivXGuTjVmj"],
  ["91876_2234362_T2_20260712_PER1.jpg", "1VGx4DxuDilGqScPU1K4ZPJQmkh35NsUs"],
  ["106689_2441772_20260430_PER1.jpg", "11Qw_eyvFAP39OxAucPJnFuUZvV8qI8s5"],
  ["106971_2434225_20260318_PER1.jpg", "1P5pb2iyo5DRgEnAVyqmRdb8V1gd9Uilc"],
  ["154313_2322808_20260712_PER1.jpg", "1g0bOSfJRlrHqiSDsT7XpIPRxNDY310ro"],
  ["170078_2426758_20260821_PER1.jpg", "1ZorzS2nnoMmDvtROvgRRM__nl9PUBXTW"],
  ["172051_2559517_20260318_PER1.jpg", "150OIgb4Mm2ZG-5SE5iTHmpMwM_-fOqWz"],
  ["500657_2234983_20260712_PER1.jpg", "192___x02yGI7duHIm5Yea8d4xSr6GkuO"],
  ["535294_2251027_T1_20260611_PER1.jpg", "1CQV98lZ0QnjyNDP01hjldZWKVyXRo8wk"],
  ["542025_2335476_20260301_PER1.jpg", "1u_wYu_egyML-eTz0GjAQZeGMxKYAiKQW"]
];

/* Registro alternativo con imágenes alojadas en el propio sitio (scripts/build_perusat.py). */
window.PERUSAT_IMAGES = window.PERUSAT_IMAGES || {};
