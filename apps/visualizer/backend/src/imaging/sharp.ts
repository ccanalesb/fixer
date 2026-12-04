/**
 * The one sharp instance the backend uses. Import sharp from here, not from 'sharp'.
 */
import sharp from 'sharp';

/** libvips' cache keeps every input file open, and Windows cannot write or replace an open file. */
sharp.cache(false);

export default sharp;
