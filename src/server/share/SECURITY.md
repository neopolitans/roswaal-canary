# Share View at home: who can do what

Share View lets other devices of a home network look at the open project, and
draw in its sketch where they are let. It is experimental, off until it is
turned on in Settings, and only in the installed Roswaal. This says what it
opens, what each person near it could do, and which test holds each refusal.
The tests are in `tests/share.test.ts` unless another file is named.

## What it opens

- The daemon stays as it is: on 127.0.0.1, with its key.
- While Share View's page is open and **Open Share View** was pressed, there is
  a second server (`door.ts`): https, on one private IPv4 address of this
  computer, on the first free port of 4481 to 4485.
- It is shut when that page is closed (after 5 seconds, so that the page can be
  loaded again; nothing of the project is answered meanwhile), when Roswaal's
  window that it was opened from is closed, loaded again or crashes, when Share
  View is switched off (within a few seconds also in another Roswaal of this
  computer), when another project is opened, and when Roswaal ends. A page that
  is there and answers no more for some ten seconds counts as closed: *comes by
  itself where its page is there and answers no more*.
- It has a list of its own of what it answers (`answersOf`). It never has the
  daemon's app, session, routes or key.

| Asked for | By whom |
| --- | --- |
| The page for devices, the editor's public files, the trust page, the certificate | anybody in the same network |
| Coming in with a code | anybody in the same network with the code |
| The stream, and leaving | a device whose code was taken |
| Six readings, and saying where its camera is | a device let in by a press on the computer |
| Drawing in Sketch | a device let in that was also let draw |

Nothing else can be asked for of the door: *answers nothing of the daemon's but the six
readings, to one that may do all it can*.

## Only ever the person's choice

Roswaal never turns Share View on, opens it or lets a device in by itself. The
tests are in `tests/sharechoice.test.ts`.

- **On**: the switch is the daemon's, in `.roswaal/share-view` in your home
  folder, and only the press in Settings writes it. While it is off the daemon
  refuses all of Share View, whoever asks. No roswaal.json, place, sketch, file
  of settings or of keys, theme or address switches it on, and no update.
- **Open**: only the press in Share View's window. The daemon begins with it
  closed, and has nothing kept that would open it. The window itself opens from
  Roswaal's menu alone: by its address, with nothing or with another window's
  name in it, it says that it is closed.
- **Let in**: only the press beside the device's digits, for each device and
  each time Share View is opened. Within one opening a device that slept comes
  back by its key.

## A stranger in the same network

Can: load the pages in the table's first row, so learn that Roswaal is open
here. With many addresses of their own they can also **hinder** a device, by
taking up the ways in as fast as they are freed: it comes in late, or not while
that goes on. They do not get in themselves by it, and a device that is in is
not cut off. Cannot:

- fill the memory or stop the program with many questions: each public file is
  held once and answered from that copy, and by its exact name; eight questions
  may wait on one connection, and answers go out no faster than they are taken:
  *get nowhere with a thousand questions on one connection*, *are given a file
  by its exact name, and one copy of it is kept*;
- keep a device out from one address by holding every way in: a stranger's
  connection lasts a minute, and of too many (12 from an address, 40 in all) one
  makes room, first one that has asked nothing: *do not keep a device out by
  holding every way in*, *make room with those first that have asked nothing*,
  *are cut off after a while, asking or not, and one that is here is not*;
- use up or lock the code by wrong ones: *is not kept from one with the code by
  all the wrong ones there were*;

- read or change anything of the project: *gives anybody in the network its
  pages and the certificate, and nothing else without a key*;
- guess a code: it has 128 bits, and holds for two minutes and one device:
  *takes a code for one device, and shows another*, *takes none that is old*;
- read a file by a clever path: *serves no file by a path that leads elsewhere*;
- come from another network than the one chosen: *cuts off who is not in that
  network*, and `tests/sharecertificate.test.ts`, *tell a neighbour from one
  behind the router*.

Routers and security software knock at every open port by themselves, for
hours. That is lived with: *is lived with: who is here goes on, who comes can
come, and nothing piles up*. The page then says that something keeps knocking.

A web page open in somebody's browser cannot reach in either: *refuses another
name, another site and another origin*, *is framed by nobody, asks nobody else
and is kept nowhere*.

## A stranger with a photo of the code

May ask to come in, once, within the two minutes. They then wait, and are told
four digits and nothing else: *tells one that waits its digits, the same as
here, and nothing of the project*. Somebody at the computer would have to press
**Let In**. The digits are there so that the right device is let in. They do
not prove that nobody stands between the two: a page cannot see the certificate
it came with. That is what trusting the certificate is for.

## A device that was let in

Can see the place the editor shows, with the names of everything in it, its
sketch, and shapes not made yet; which part is picked; and where the cameras
are. If it may draw, it can draw, and rub out anything in the sketch. Undo in
the editor takes back what was done in the editor alone: what a device rubbed
out is brought back by Undo on that device, for as long as it is there. So let
draw whom you would hand the pencil. Cannot:

- change the place, save, or do anything of Build: *is only looking, until it
  is let draw, and drawing after that and nothing else*;
- speak for another view or for a window of the editor's own, which may do
  more: *is written anew: its view, camera and project are not its own to
  choose*. The channel by which the editor knows its own windows is carried by
  nobody;
- see another file of the project, or a script's source or which file writes
  it: *is of the place alone that the editor shows, and of no other file*,
  *is no script's source, and not which file of the project writes it*;
- get an asset the place does not name, or have one downloaded through your
  sign-in: *is no asset but those the place names, through nobody's sign-in*;
- learn the project's folder, your account's name on the computer or who is
  signed in with Roblox: *names no folder of this computer*.

It is let go by **Remove**, or after half an hour without a word, and its
connections are cut: *lets one go that is refused*, *lets nothing of one that is
removed stay: its connections are cut*, *knows it again after it slept, and lets it go after half an
hour*. A device in somebody else's hands can do what it was let do until then.
A slow one cannot fill the computer's memory: *is told less, and is let go
before what waits for it fills the memory*. One that floods is held to 200
messages a request and 300 a second, to asking for all of a topic once a
second, and to beginning anew ten times in ten seconds: *has so many messages
passed on in a second, and no more*, *is told a topic anew once a second at
most*, *does not begin anew without end*, *is greeted as new for a page of its
own alone, and not for leaving and looking again*. One change of a drawing names
40,000 lines at most and takes few steps over many (`tests/sketchchange.test.ts`,
`tests/seconddraws.test.ts`), and the next is done once the last is: *has its
next change done once the last is, and not before*.

What it saw it may keep: a picture on its screen cannot be taken back.

## Somebody between the device and the computer

Sees nothing and changes nothing once a device trusts the certificate: the
browser refuses any other. **The weak moment is the first trust.** Somebody
already in the network could then hand the device a certificate of their own,
and one that is trusted could stand in for any site there. So the computer
shows the fingerprint to compare before the trust is turned on, and the page on
the device says to; it does not show the fingerprint itself, as that page could
be the stranger's. If somebody trusts without comparing, nothing here helps.

**A device that only went past its browser's warning has no protection from
somebody in between.** What goes back and forth is still encrypted, so nobody
reads it by listening. But the device does not know that it talks to the
computer: somebody already in the network could pass everything along, the four
digits too, see what the device sees, and draw where it may. They could not
change the place or reach anything else.

It is easy to stop there: past the warning the trust page opens, everything
seems to work, and nothing has been trusted yet. One sees it by the browser's
address bar, which goes on saying **Not Secure**. Nothing is kept from such a
device for it. The trust page therefore says first that nothing is done yet, and
its last step is to look at that address. The whole way was gone through on an
iPad: the fingerprint is shown there before anything is installed, and after the
switch the address no longer says Not Secure.

iPadOS warns on that way that such a certificate lets third parties view private
data. That is true of one in the wrong hands, and it is why the fingerprint is
compared. This one is limited to addresses of the home network by what it says
of itself, may not sign for another that signs, and has no key any more that
could sign anything at all: *is signed by the one a device trusts, for every
address its router may give*, *hands on no key that signs*.

## The certificate and its key

Made on this computer the first time Share View is opened in a network
(`certificate.ts`). The key that signs is let go at once and is in no file, so
nobody can make a second certificate that a device would believe: *never writes
the key that signs* (`tests/sharekeeping.test.ts`), *hands on no key that
signs* (`tests/sharecertificate.test.ts`).

What is kept, in `.roswaal/share` in your home folder, is the door's own
certificate and key. The certificate names the addresses a router may give in
that network, up to 254, so that a new address needs no new trust. It lasts a
year.

**Somebody who copies that key**, and is in that network, could stand in for
any of those addresses toward a device that trusts it: this computer, but also
a printer, a television, a storage box or a neighbour's device that has one of
them. That works on https alone, and only on devices that trust this
certificate. The two addresses that are most often the router's (.1 and .254)
are left out, but a router may have another, or a second one, and that could be
stood in for as well. **It fits every other network with the same range too**,
as many homes, cafés and hotels have (192.168.0 and 192.168.1): somebody with
the key who is in one of those together with your device could stand in for what
is there. It is of no use for any site on the internet. Share View does not
notice that it is in another network with the same range: Windows alone tells a
network's name without asking further, and that changes by itself.

So the key is readable by your account alone, and that is looked at each time
the door opens. One that another account could read is thrown away and made
anew: *throws away a key that another account could read, and says so*, *stays
closed where no key can be kept from others*, *is looked at as this system has
it* (`tests/sharekeeping.test.ts`). Administrators of the computer can always
read it, as can any program that runs as you.

**Forgetting** throws away this computer's part only. A device goes on trusting
until it is taken off there. If the key may have been copied, take it off every
device: forgetting here does not undo a copy.

## A project made by somebody else

Its place is data here: it is drawn, and none of its scripts are run or sent.
It can name assets, and a device can then ask for those of them that are
already on this computer for that project; it cannot have others fetched. It
cannot turn Share View on, let a device in or change what one may do: all of
that is pressed on the page. Opening another project shuts the door: *comes
with another project, and not with the same one opened again*.

## Another program on this computer

Under your own account it can read the daemon's key and could do what you can,
with or without Share View. Under another account it can reach the door as any
stranger in the network can, and neither key.

## The firewall

Share View adds no rule and changes none. Windows asks at the first opening,
and that yes stays after Share View is closed:

- installed with npm or from source, Roswaal runs in **node.exe**, and that is
  what Windows asks about. A yes lets **every Node program** on the computer be
  reached from networks of that kind, for as long as the rule is there.
- the Roswaal file by itself is asked about as Roswaal, and nothing of it
  answers while Share View is closed.

To take it back: Windows Security, Firewall & network protection, Allow an app
through firewall, and untick Node.js or Roswaal. The page says both before it
opens.

## What was not looked into

- Whether iPadOS keeps to the certificate's own limit on addresses. Nothing
  here depends on it, as the key that signs is gone.
- What a firewall or a guest network lets through. Share View changes neither.
