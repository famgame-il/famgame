/* האימוג'ים המצוירים של החתן (g) ושל הכלה (b) שנמצאים במשחק.
   קבצים: sheva-<id>.jpg — כל אחד נבדק בעין: ראש ותמונה שלמים, בלי חתיכות של אימוג'ים שכנים, עברית תקינה.
   לחלק הורדנו את הבועה (רק תמונה). לאימוג'ים בלי בועה, אלה עם יידיש/סלנג ואלה שפחות מובנים בלי מילים — הבועה נשארה.
   מקור: תמונות\אימוגים-חתן-וכלה-1/2/3-מקור. החיתוך: תמונות\חיתוך-אימוגים.py ו־חיתוך-אימוגים-דף3.py.
   אישה (עזרת נשים) מקבלת אימוג'ים של החתן; גבר (עזרת גברים) מקבל אימוג'ים של הכלה. */
const STICKERS = {
  g:['g-vomit','g-shoos','g-noidea','g-love','g-nowords','g-think','g-mayihye','g-noway','g-dance','g-shock',
     'g-oyoyoy','g-idea','g-crymoved','g-lost','g-angry','g-oyvey','g-smell','g-afraid','g-recheck','g-eatfirst'],
  b:['b-angry','b-ahzor','b-lomaamina','b-sleep','b-vomit','b-crylaugh','b-shoos','b-matok','b-karov','b-idea',
     'b-shock','b-gevald','b-noway','b-meakelet','b-yofi','b-think','b-whoinvented','b-metime','b-secondchance','b-respect','b-faint']
};
const stickerSrc = id => `sheva-${id}.jpg`;
