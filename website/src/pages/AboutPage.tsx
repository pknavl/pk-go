import { ContentPage } from "../components/ContentPage";

function Photo({
  name,
  alt,
  width,
  height
}: {
  name: string;
  alt: string;
  width: number;
  height: number;
}) {
  return (
    <img
      src={`/images/about/${name}.webp`}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      className="h-auto w-full"
    />
  );
}

export default function AboutPage() {
  return (
    <ContentPage eyebrow="The format" title="What is PechaKucha?">
      <Photo
        name="everyone"
        alt="A packed room waving from behind a PechaKucha Night Asheville photo frame"
        width={1200}
        height={800}
      />
      <h2>What is PechaKucha 20×20?</h2>
      <p>
        PechaKucha 20×20 is a beautifully simple presentation format where you show 20 images, each
        for 20 seconds. The images advance automatically and you talk along to the images.
      </p>
      <h2>Who invented the format?</h2>
      <p>
        The presentation format was devised by Astrid Klein and Mark Dytham of{" "}
        <a href="http://www.klein-dytham.com/">Klein Dytham architecture</a>. The first PechaKucha
        Night was held in Tokyo in their gallery/lounge/bar/club/creative kitchen,{" "}
        <a href="http://super-deluxe.com/">SuperDeluxe</a>, in February, 2003. Klein Dytham
        architecture still organize and support the global PechaKucha Night network and organize
        PechaKucha Night Tokyo.
      </p>
      <h2>Why invent this format?</h2>
      <p>
        Because architects talk too much! Give a microphone and some images to an architect — or
        most creative people for that matter — and they’ll go on forever! Give PowerPoint to anyone
        else and they have the same problem.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Photo
          name="ripple"
          alt="A presenter holding a bowl beside a slide of rippling water"
          width={950}
          height={633}
        />
        <Photo
          name="mona-lisa"
          alt="A presenter and a full house looking at a Mona Lisa holding a cat"
          width={950}
          height={633}
        />
      </div>
      <h2>What are PechaKucha Nights?</h2>
      <p>
        PechaKucha Nights are informal and fun gatherings where creative people get together and
        share their ideas, works, thoughts, holiday snaps — just about anything, really — in the
        PechaKucha 20×20 format. Every PechaKucha Night city is hosted by a local organiser, who has
        an annual Handshake Agreement with PechaKucha HQ to run their event series. This ensures
        that each PechaKucha Night is relevant to their city, and can create a unique platform to
        uncover that city’s creativity.
      </p>
      <h2>Why have PechaKucha Nights gone viral globally?</h2>
      <p>
        With PechaKucha Nights in over 1,200 cities around the world, we have discovered that most
        cities—not just Tokyo—have virtually no public spaces where people can show and share their
        work in a relaxed way. If you have just graduated from college and finished your first
        project in the real world, where can you show it? It probably won’t get into a magazine, and
        you don’t have enough photos for a gallery show or a lecture, but PechaKucha is the perfect
        platform to show and share your work.
      </p>
      <h2>Where are PechaKucha Nights held?</h2>
      <p>
        PechaKucha Nights are mostly held in fun spaces with a bar, similar to the home of
        PechaKucha Night, SuperDeluxe, which is a space for “thinking and drinking.” To date,
        PechaKucha Nights have been held in bars, restaurants, clubs, beer gardens, homes, studios,
        universities, churches, prisons (disused), beaches, swimming pools, even a quarry!
      </p>
      <Photo
        name="illustrator"
        alt="An illustrator drawing the night's talks on a large white wall"
        width={1000}
        height={667}
      />
      <h2>Who can present?</h2>
      <p>
        Anyone can present—this is the beauty of PechaKucha Nights. Astrid’s daughter presented when
        she was 5 (about her artwork) and Mark’s mother presented when she was 69 (about her
        elaborate wedding cake creations).
      </p>
      <h2>What can people present?</h2>
      <p>
        The key to a great presentation is to present something you love. Most people use PechaKucha
        Night to present their latest creative projects or work. Some people share their passion and
        show their prized collection of Nana Mouskouri records, while others share photos of their
        latest visit to a construction site or their recent holiday snaps. We always recommend
        people go and see a PechaKucha Night before they ask to present to get a good feel for what
        it’s all about.
      </p>
      <Photo
        name="art-talk"
        alt="A presenter in a red coat beside a bright slide of their artwork"
        width={1200}
        height={800}
      />
      <h2>What makes a good PechaKucha?</h2>
      <p>
        Good PechaKucha presentations are the ones that uncover the unexpected — unexpected talent,
        unexpected ideas. Some PechaKuchas tell great stories about a project or a trip. Some are
        incredibly personal, some are incredibly funny, but all are very different, and they turn
        each PechaKucha Night into “a box of chocolates.”
      </p>
      <Photo
        name="photo-frame"
        alt="Three guests laughing behind the PechaKucha Night photo frame"
        width={1600}
        height={1068}
      />
      <h2>Who runs PechaKucha Nights?</h2>
      <p>
        Each PechaKucha Night is run by a city organizer. They are more like stewards, who look
        after the PechaKucha spirit in each city. All PKN organizers must have a regular day job and
        they run PechaKucha Nights only for the inspiration, love, and fun of it. They mostly come
        from the creative fields. The PKN organizer is usually supported by a big team of volunteers
        — when it comes to putting on a PechaKucha Night, the more helping hands the better. The
        global PechaKucha network is organized and supported by Klein Dytham architecture.
      </p>
      <p>
        <a href="https://www.pechakucha.com/communities/asheville">Watch past presentations!</a>
      </p>
    </ContentPage>
  );
}
