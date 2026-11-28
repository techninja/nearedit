/**
 * Help text of `nearedit credits`, kept beside the command.
 * @module bin/lib/creditsHelp
 */

export const CREDITS_OVERVIEW = '  nearedit credits  <edl.json> [--format txt|md] [-o file]';

export const CREDITS_USAGE = {
  credits: `nearedit credits <edl.json> [--format txt|md] [-o file]

  Write the credits a timeline owes: one line for every source its clips
  carry a credit for ("credit": { "title": …, "creator": …, "license": …,
  "url": … }), in the order they first appear — title, creator, licence and
  where it is from. Only clips that are seen or heard count. Prints the
  file's path; when no clip carries a credit nothing is written.
  See docs/app-spec/STOCK.md.

  --format <txt|md>     Plain text for a description box (default), or Markdown with
                        links; taken from -o when it ends in one
  -o, --output <file>   Where to write (default: beside the document,
                        <name>.credits.txt; an existing file is replaced)
  --media <dir>         Also allow media from this folder (may be repeated)

  A clip whose file says it must be credited (the "source" in
  <file>.nearedit.json) and that carries no credit is listed on stderr.`,
};
